// Túnel SSH até o Postgres da VM: localhost:5435 -> 127.0.0.1:5435 na VM.
// O endereço vem de TUNNEL_HOST (server/.env). Se a porta já responde, não faz nada.
import net from 'node:net';
import { spawn } from 'node:child_process';

const PORT = 5435;
const VM = process.env.TUNNEL_HOST?.trim();

const alreadyOpen = await new Promise((resolve) => {
  const socket = net.connect(PORT, '127.0.0.1');
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('error', () => resolve(false));
});

if (alreadyOpen) {
  console.log(`Banco já respondendo em localhost:${PORT}.`);
  process.exit(0);
}
if (!VM) {
  console.log('Sem TUNNEL_HOST no server/.env: nenhum túnel aberto.');
  process.exit(1);
}

const ssh = spawn(
  'ssh',
  ['-N', '-o', 'BatchMode=yes', '-o', 'ServerAliveInterval=30', '-o', 'ExitOnForwardFailure=yes', '-L', `${PORT}:127.0.0.1:${PORT}`, VM],
  { stdio: 'inherit' },
);
console.log(`Túnel SSH aberto: localhost:${PORT} -> Postgres da VM.`);
ssh.on('exit', (code) => process.exit(code ?? 0));
