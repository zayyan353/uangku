import { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import Modal from './Modal';
import { createQrReceiver, encodeQrTransfer, qrFramePath, type QrFrameSet } from '../lib/qrTransfer';

/** How long each code stays on screen. A phone camera reads one in well under this. */
const FRAME_MS = 450;
/** The camera picture is read at most this wide, which is enough for a code that fills a third of it. */
const SCAN_WIDTH = 720;
const SCAN_EVERY_MS = 120;

const quiet = 4;

/** One frame drawn as SVG: dark modules on a white field with the 4-module quiet zone, in light and dark theme alike. */
function QrFrame({ frame, label }: { frame: string; label: string }) {
  const { size, path } = useMemo(() => qrFramePath(frame), [frame]);
  const side = size + quiet * 2;
  return <svg className="qr-code" viewBox={`${-quiet} ${-quiet} ${side} ${side}`} role="img" aria-label={label} shapeRendering="crispEdges">
    <rect x={-quiet} y={-quiet} width={side} height={side} className="qr-code-field" />
    <path d={path} className="qr-code-dark" />
  </svg>;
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

export function QrSendDialog({ load, onClose, onSendFile }: { load: () => Promise<string>; onClose: () => void; /** MW-355a: shares or downloads the full backup file. */ onSendFile?: () => void }) {
  const [set, setSet] = useState<QrFrameSet | null>(null);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  // The backup is read once, when the dialog opens; a later save does not change the codes on screen.
  const first = useRef(load);
  useEffect(() => {
    let live = true;
    first.current().then(encodeQrTransfer).then(value => { if (live) setSet(value); },
      (reason: unknown) => { if (live) setError(reason instanceof Error ? reason.message : 'Kode QR belum dapat dibuat.'); });
    return () => { live = false; };
  }, []);
  const count = set?.frames.length ?? 0;
  useEffect(() => {
    if (paused || count < 2) return;
    const timer = window.setInterval(() => setIndex(current => (current + 1) % count), FRAME_MS);
    return () => window.clearInterval(timer);
  }, [paused, count]);
  const seconds = Math.ceil(count * FRAME_MS / 1000);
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
        <QrFrame frame={set.frames[index]} label={`Kode QR ${index + 1} dari ${count}`} />
        <p className="field-help qr-transfer-count" data-testid="qr-send-count" data-index={index + 1} data-count={count}>
          Kode {index + 1} dari {count}{count > 1 ? ` · satu putaran sekitar ${seconds} detik. Kode yang terlewat muncul lagi di putaran berikutnya.` : ''}
        </p>
      </>}
    </div>
    <div className="modal-footer">
      {count > 1 && <button type="button" className="button secondary" aria-pressed={paused} onClick={() => setPaused(value => !value)}>{paused ? 'Lanjutkan' : 'Jeda'}</button>}
      {count > 1 && paused && <button type="button" className="button secondary" onClick={() => setIndex(current => (current + 1) % count)}>Kode berikutnya</button>}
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
  const [progress, setProgress] = useState<{ got: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const stop = () => {
    window.clearInterval(timer.current); timer.current = undefined;
    stream.current?.getTracks().forEach(track => track.stop()); stream.current = null;
  };
  useEffect(() => stop, []);

  async function start() {
    setError(''); setProgress(null); setState('starting');
    if (!navigator.mediaDevices?.getUserMedia) { setError('Browser ini tidak bisa memakai kamera untuk Uangku.'); setState('idle'); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (reason) { setError(cameraProblem(reason)); setState('idle'); return; }
    const element = video.current!;
    element.srcObject = stream.current;
    await element.play().catch(() => undefined);
    setState('scanning');
    const receiver = createQrReceiver();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    let busy = false;
    timer.current = window.setInterval(async () => {
      if (busy || !stream.current || !context || element.videoWidth === 0) return;
      busy = true;
      try {
        const scale = Math.min(1, SCAN_WIDTH / element.videoWidth);
        canvas.width = Math.round(element.videoWidth * scale); canvas.height = Math.round(element.videoHeight * scale);
        context.drawImage(element, 0, 0, canvas.width, canvas.height);
        const found = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
        if (!found) return;
        const result = await receiver.add(found.binaryData);
        if (result.state === 'progress' || result.state === 'repeat') setProgress({ got: result.got, total: result.total });
        else if (result.state === 'failed') { stop(); setError(result.message); setState('idle'); }
        else if (result.state === 'done') { stop(); onText(result.text); }
      } finally { busy = false; }
    }, SCAN_EVERY_MS);
  }

  return <Modal title="Terima dari perangkat lain" onClose={() => { stop(); onClose(); }}>
    <div className="modal-body qr-transfer" data-testid="qr-receive" data-state={state}>
      <p className="confirm-copy">Di perangkat pengirim, buka menu akun lalu pilih “Kirim ke perangkat lain”. Arahkan kamera ke kodenya sampai semuanya terbaca. Sebelum ada yang diganti, Uangku menanyakannya dulu seperti saat memulihkan file cadangan.</p>
      <video ref={video} className="qr-video" hidden={state !== 'scanning'} muted playsInline aria-label="Gambar kamera" />
      {progress && <div className="qr-transfer-progress" role="status" data-testid="qr-receive-progress" data-got={progress.got} data-total={progress.total}>
        <progress max={progress.total} value={progress.got} aria-label="Kode yang sudah terbaca" />
        <span className="field-help">{progress.got} dari {progress.total} kode terbaca</span>
      </div>}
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
