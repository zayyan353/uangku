import { answerFileRead, type FileReadRequest } from './fileRead';

// Runs inside the Web Worker started by fileReadThread.ts.
self.onmessage = (event: MessageEvent<FileReadRequest>) => { self.postMessage(answerFileRead(event.data)); };
