import { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import Modal from './Modal';
import { createQrReceiver, encodeQrTransfer, formatCodeList, parseCodeList, qrCodeCount, qrFramePath, type QrDensity, type QrFrameSet } from '../lib/qrTransfer';

/**
 * MW-356a: how long each code stays on screen. One second is the default; a poor camera gets more time.
 * MW-360: 0.4 and 0.2 seconds for a sharp camera. Nothing under 0.17: more than six changes a second is more than
 * three flashes a second, which can set off a seizure (WCAG 2.3.1).
 */
const SPEEDS = [{ ms: 200, label: 'Kilat (0,2 detik)' }, { ms: 400, label: 'Sangat cepat (0,4 detik)' }, { ms: 600, label: 'Cepat (0,6 detik)' }, { ms: 1000, label: 'Sedang (1 detik)' }, { ms: 1500, label: 'Pelan (1,5 detik)' }, { ms: 2000, label: 'Sangat pelan (2 detik)' }];
const DEFAULT_MS: Record<QrDensity, number> = { padat: 1000, biasa: 1000, besar: 1500 };
/** MW-356a: what each code size is for, measured with made-up blurred and dim camera pictures (see MICRO_TASKS). */
const DENSITY_HELP: Record<QrDensity, string> = {
  padat: 'Kode paling sedikit, untuk kamera yang tajam dan ruangan terang. Kalau banyak yang terlewat, pilih “Biasa” atau “Kamera jelek”.',
  biasa: 'Untuk kamera biasa, juga kalau gambarnya agak buram atau ruangannya redup. Kode yang terlewat muncul lagi di putaran berikutnya. Kalau masih susah terbaca, pilih “Kamera jelek”.',
  besar: 'Kode lebih besar, untuk kamera yang buram atau ruangan yang redup. Kecepatannya mulai dari “Pelan (1,5 detik)”, dan bisa diubah. Kode yang sudah terbaca di penerima tetap tersimpan.',
};
/** The camera picture is read at most this wide. The centre of the picture is read at full sharpness on every other look. */
const SCAN_WIDTH = 720;
const SCAN_EVERY_MS = 120;
/** The share of the shorter side read at full sharpness: the square drawn over the camera picture. */
const CENTRE = 0.8;
/** MW-356b: past this, one round of codes is called long and the single file is pointed to. */
const LONG_ROUND_MS = 3 * 60_000;
const DENSITIES: [QrDensity, string][] = [['padat', 'Padat'], ['biasa', 'Biasa'], ['besar', 'Kamera jelek']];
/** The missing code numbers are listed once this few are left; a longer list would not help anyone type it. */
const MISSING_SHOWN = 40;

const quiet = 4;

/** One frame drawn as SVG: dark modules on a white field with the 4-module quiet zone, in light and dark theme alike. */
function QrFrame({ frame, label }: { frame: string; label: string }) {
  const { size, path } = useMemo(() => qrFramePath(frame), [frame]);
  const side = size + quiet * 2;
  // MW-359a: the square box gets its height from its own width, not from the SVG. Safari on iPhone gave the SVG no
  // height in the dialog's grid, so the text and buttons below were drawn over the code.
  return <div className="qr-code-box" data-testid="qr-code-box">
    <svg className="qr-code" width="100%" height="100%" viewBox={`${-quiet} ${-quiet} ${side} ${side}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect x={-quiet} y={-quiet} width={side} height={side} className="qr-code-field" />
      <path d={path} className="qr-code-dark" />
    </svg>
  </div>;
}

/**
 * MW-325a: shows the full backup as a run of QR codes for another device to scan. The codes cycle by themselves;
 * the owner can pause and step. Nothing is sent anywhere: whoever can see the screen can read the codes.
 */
/** MW-355a: above this many codes the single file is offered first, since scanning that many takes minutes. */
const MANY_CODES = 8;

/**
 * MW-355a: the same full backup as one file, photos included, through the system share sheet where the browser has
 * one, else as a download. AirDrop or a cable moves it straight between the owner's devices; other apps in the share
 * sheet may keep it on their own servers, so the wording promises nothing about them.
 */
function SendAsFile({ onSendFile, many }: { onSendFile: () => void; many: boolean }) {
  return <section className="qr-transfer-file" data-testid="qr-send-file" aria-labelledby="qr-send-file-title">
    <h3 id="qr-send-file-title" className="field-label">{many ? 'Paling cepat: kirim sebagai satu file' : 'Bisa juga lewat satu file'}</h3>
    <p className="field-help">Satu file cadangan lengkap, foto bukti ikut. Di perangkat lain, buka menu akun, pilih “Pulihkan cadangan”, lalu pilih filenya.
      Lewat AirDrop atau kabel, file pindah langsung antar perangkatmu. Aplikasi lain di menu bagikan, misalnya chat atau penyimpanan awan, bisa menyimpannya di server mereka.</p>
    <button type="button" className={`button ${many ? 'primary' : 'secondary'}`} onClick={onSendFile}>Kirim sebagai file</button>
  </section>;
}

/** MW-359b: the speed's own name, so each estimate says how fast it counts the codes. */
function speedLabel(ms: number): string {
  return SPEEDS.find(option => option.ms === ms)?.label ?? SPEEDS[1].label;
}

/** "1 menit 30 detik" or "45 detik", for how long one round of codes takes. */
function duration(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} detik`;
  const minutes = Math.floor(seconds / 60), rest = seconds % 60;
  return rest ? `${minutes} menit ${rest} detik` : `${minutes} menit`;
}

export function QrSendDialog({ load, onClose, onSendFile }: { load: () => Promise<string>; onClose: () => void; /** MW-355a: shares or downloads the full backup file. */ onSendFile?: () => void }) {
  const [set, setSet] = useState<QrFrameSet | null>(null);
  const [error, setError] = useState('');
  const [density, setDensity] = useState<QrDensity>('biasa');
  const [speed, setSpeed] = useState(DEFAULT_MS.biasa);
  // MW-356a: the codes the receiver still misses, as typed by the owner; empty means every code.
  const [only, setOnly] = useState<number[]>([]);
  const [onlyText, setOnlyText] = useState('');
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(false);
  // The backup is read once, when the dialog opens; a later save does not change the codes on screen.
  const first = useRef(load);
  useEffect(() => {
    let live = true;
    first.current().then(encodeQrTransfer).then(value => { if (live) setSet(value); },
      (reason: unknown) => { if (live) setError(reason instanceof Error ? reason.message : 'Kode QR belum dapat dibuat.'); });
    return () => { live = false; };
  }, []);
  const frames = useMemo(() => set?.frames(density) ?? [], [set, density]);
  const count = frames.length;
  const shown = only.length ? only : null;
  const length = shown?.length ?? count;
  useEffect(() => {
    if (paused || length < 2) return;
    const timer = window.setInterval(() => setPosition(current => (current + 1) % length), speed);
    return () => window.clearInterval(timer);
  }, [paused, length, speed]);
  const index = shown ? shown[position % shown.length] : position % Math.max(1, count);
  // MW-359b: the chosen size at the chosen speed, every other size at the speed it starts with, each speed named.
  const paceOf = (value: QrDensity) => value === density ? speed : DEFAULT_MS[value];
  function chooseDensity(next: QrDensity) {
    if (next === density) return;
    // The numbers change with the size, so a typed list of missing codes no longer fits.
    setDensity(next); setSpeed(DEFAULT_MS[next]); setOnly([]); setOnlyText(''); setPosition(0);
  }
  function showOnly() {
    const list = parseCodeList(onlyText, count);
    setOnly(list); setPosition(0);
  }
  return <Modal title="Kirim ke perangkat lain" onClose={onClose}>
    <div className="modal-body qr-transfer" data-testid="qr-send">
      <p className="confirm-copy">Di perangkat lain, buka Uangku, pilih “Terima dari perangkat lain”, lalu arahkan kameranya ke kode di bawah sampai semuanya terbaca.</p>
      <p className="notice warning" role="note"><span><strong>Kode ini berisi semua catatanmu.</strong> Siapa pun yang bisa memotret layar ini bisa membacanya, jadi tunjukkan hanya ke perangkatmu sendiri.</span></p>
      {onSendFile && <SendAsFile onSendFile={onSendFile} many={!set || count > MANY_CODES} />}
      {onSendFile && <h3 className="field-label qr-transfer-or">Atau pindai kode QR</h3>}
      {onSendFile && <p className="field-help">Foto bukti tidak ikut lewat kode QR.</p>}
      {error && <p className="notice error" role="alert" data-testid="qr-send-error"><span>{error}</span></p>}
      {!set && !error && <p className="field-help" role="status">Menyiapkan kode QR…</p>}
      {set && <>
        <div className="qr-transfer-options">
          <div className="segmented-control compact" role="group" aria-label="Ukuran kode">
            {DENSITIES.map(([value, label]) => <button key={value} type="button" aria-pressed={density === value} className={density === value ? 'active' : ''} onClick={() => chooseDensity(value)}>{label}</button>)}
          </div>
          <label className="qr-transfer-speed">
            <span className="field-label">Kecepatan</span>
            <select className="select-input" value={speed} onChange={event => setSpeed(Number(event.target.value))}>
              {SPEEDS.map(option => <option key={option.ms} value={option.ms}>{option.label}</option>)}
            </select>
          </label>
        </div>
        <p className="field-help" data-testid="qr-send-density">{DENSITY_HELP[density]}</p>
        {/* MW-356b: how long one round takes at each size before anything is scanned, at each size's own speed. */}
        <div className="qr-transfer-estimates" data-testid="qr-send-estimates">
          <p className="field-help">Satu putaran tanpa ada yang terlewat:</p>
          <ul>{DENSITIES.map(([value, label]) => <li key={value} className={value === density ? 'active' : undefined}>
            <span>{label}</span>: <span>{duration(qrCodeCount(set.pieces, value) * paceOf(value))}</span> · <span className="qr-transfer-pace">{speedLabel(paceOf(value))}</span>
          </li>)}</ul>
          {onSendFile && length * speed > LONG_ROUND_MS && <p className="field-help">Kalau terasa terlalu lama, kirim sebagai file di atas.</p>}
        </div>
        <QrFrame frame={frames[index]} label={`Kode QR ${index + 1} dari ${count}`} />
        <p className="field-help qr-transfer-count" data-testid="qr-send-count" data-index={index + 1} data-count={count} data-shown={length}>
          Kode {index + 1} dari {count}{length > 1 ? ` · satu putaran sekitar ${duration(length * speed)}` : ''}{shown ? ` · hanya ${length} kode yang belum terbaca` : ''}
        </p>
        {count > 1 && <form className="qr-transfer-only" onSubmit={event => { event.preventDefault(); showOnly(); }}>
          <label>
            <span className="field-label">Hanya kode yang belum terbaca</span>
            <span className="field-help">Ketik nomor yang ditampilkan penerima, misalnya 3, 7, 12–15.</span>
            <input className="field-input" type="text" inputMode="numeric" value={onlyText} onChange={event => setOnlyText(event.target.value)} placeholder="3, 7, 12–15" />
          </label>
          <div className="qr-transfer-only-actions">
            <button type="submit" className="button secondary">Tampilkan nomor ini</button>
            {shown && <button type="button" className="button secondary" onClick={() => { setOnly([]); setOnlyText(''); setPosition(0); }}>Semua kode</button>}
          </div>
        </form>}
      </>}
    </div>
    <div className="modal-footer">
      {length > 1 && <button type="button" className="button secondary" aria-pressed={paused} onClick={() => setPaused(value => !value)}>{paused ? 'Lanjutkan' : 'Jeda'}</button>}
      {length > 1 && paused && <button type="button" className="button secondary" onClick={() => setPosition(current => (current + 1) % length)}>Kode berikutnya</button>}
      <button type="button" className="button primary" onClick={onClose}>Selesai</button>
    </div>
  </Modal>;
}

function cameraProblem(reason: unknown): string {
  const name = reason instanceof DOMException ? reason.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, lalu coba lagi.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Kamera tidak ditemukan di perangkat ini.';
  if (name === 'NotReadableError') return 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu coba lagi.';
  return 'Kamera belum dapat dibuka di browser ini.';
}

/**
 * MW-325a: reads the codes of another device with the camera and hands the joined backup to the usual restore,
 * which still asks before anything is replaced. The camera picture is read on this device only and never stored.
 */
export function QrReceiveDialog({ onText, onClose, onPickFile }: { onText: (text: string) => void; onClose: () => void; /** MW-355a: opens the usual restore from a backup file. */ onPickFile?: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'idle' | 'starting' | 'scanning'>('idle');
  const [progress, setProgress] = useState<{ got: number; total: number; missing: number[] } | null>(null);
  // MW-356a: what has been read stays for as long as the dialog is open, also when the camera is opened again.
  const receiver = useRef(createQrReceiver());
  const [error, setError] = useState('');
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const stop = () => {
    window.clearInterval(timer.current); timer.current = undefined;
    stream.current?.getTracks().forEach(track => track.stop()); stream.current = null;
  };
  useEffect(() => stop, []);

  async function start() {
    setError(''); setState('starting');
    if (!navigator.mediaDevices?.getUserMedia) { setError('Browser ini tidak bisa memakai kamera untuk Uangku.'); setState('idle'); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (reason) { setError(cameraProblem(reason)); setState('idle'); return; }
    const element = video.current!;
    element.srcObject = stream.current;
    await element.play().catch(() => undefined);
    setState('scanning');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    let busy = false, centre = false;
    timer.current = window.setInterval(async () => {
      if (busy || !stream.current || !context || element.videoWidth === 0) return;
      busy = true;
      try {
        // Every other look reads the square in the middle at full sharpness, so a small or blurred code still has
        // enough pixels per module; the other looks read the whole picture, for a code held off centre.
        const width = element.videoWidth, height = element.videoHeight;
        centre = !centre;
        const side = Math.round(Math.min(width, height) * CENTRE);
        const [sx, sy, sw, sh] = centre ? [(width - side) / 2, (height - side) / 2, side, side] : [0, 0, width, height];
        const scale = Math.min(1, SCAN_WIDTH / sw);
        canvas.width = Math.round(sw * scale); canvas.height = Math.round(sh * scale);
        context.drawImage(element, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        const found = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
        if (!found) return;
        const result = await receiver.current.add(found.binaryData);
        if (result.state === 'progress' || result.state === 'repeat') setProgress({ got: result.got, total: result.total, missing: result.missing });
        else if (result.state === 'failed') {
          stop(); setError(result.message); setState('idle');
          if (result.restart) { receiver.current = createQrReceiver(); setProgress(null); }
        }
        else if (result.state === 'done') { stop(); onText(result.text); }
      } finally { busy = false; }
    }, SCAN_EVERY_MS);
  }

  return <Modal title="Terima dari perangkat lain" onClose={() => { stop(); onClose(); }}>
    <div className="modal-body qr-transfer" data-testid="qr-receive" data-state={state}>
      <p className="confirm-copy">Di perangkat pengirim, buka menu akun lalu pilih “Kirim ke perangkat lain”. Arahkan kamera ke kodenya sampai semuanya terbaca. Sebelum ada yang diganti, Uangku menanyakannya dulu seperti saat memulihkan file cadangan.</p>
      <div className="qr-video-frame" hidden={state !== 'scanning'}>
        <video ref={video} className="qr-video" muted playsInline aria-label="Gambar kamera" />
      </div>
      {progress && <div className="qr-transfer-progress" role="status" data-testid="qr-receive-progress" data-got={progress.got} data-total={progress.total}>
        <progress max={progress.total} value={progress.got} aria-label="Kode yang sudah terbaca" />
        <span className="field-help">{progress.got} dari {progress.total} kode terbaca. Yang sudah terbaca tetap tersimpan, jadi kode yang terlewat cukup ditunggu sampai muncul lagi.</span>
        {progress.missing.length > 0 && progress.missing.length <= MISSING_SHOWN && progress.got > 0 && <span className="field-help qr-transfer-missing" data-testid="qr-receive-missing">
          Belum terbaca: {formatCodeList(progress.missing)}. Ketik nomor ini di pengirim, di “Hanya kode yang belum terbaca”.
        </span>}
      </div>}
      {state === 'scanning' && <p className="field-help">Taruh kodenya di dalam kotak. Kalau banyak yang terlewat, pilih “Kamera jelek” atau kecepatan yang lebih pelan di perangkat pengirim.</p>}
      {state === 'scanning' && !progress && <p className="field-help" role="status">Mencari kode QR Uangku…</p>}
      {error && <p className="notice error" role="alert" data-testid="qr-receive-error"><span>{error}</span></p>}
      {onPickFile && state !== 'scanning' && <p className="field-help" data-testid="qr-receive-file">Dapat file cadangan dari perangkat lain, misalnya lewat AirDrop? Pilih “Pakai file cadangan”.</p>}
    </div>
    <div className="modal-footer">
      <button type="button" className="button secondary" onClick={() => { stop(); onClose(); }}>Batal</button>
      {onPickFile && state !== 'scanning' && <button type="button" className="button secondary" onClick={() => { stop(); onPickFile(); }}>Pakai file cadangan</button>}
      {state !== 'scanning' && <button type="button" className="button primary" disabled={state === 'starting'} onClick={() => void start()}>{state === 'starting' ? 'Membuka kamera…' : error ? 'Coba lagi' : 'Buka kamera'}</button>}
    </div>
  </Modal>;
}
