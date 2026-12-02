// Titik masuk: server MCP lewat stdio. Stdout dipakai protokol MCP, jadi pesan untuk manusia ke stderr.

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { buatServer } from './server';

await buatServer({ folder: process.env.UANGKU_BACKUP_DIR }).connect(new StdioServerTransport());
console.error('uangku-mcp berjalan (baca-saja).');
