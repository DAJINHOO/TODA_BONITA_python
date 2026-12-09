export const socket = io({
  autoConnect: false,
  transports: ['websocket', 'polling'],
  reconnectionDelay: 2000,
  reconnectionDelayMax: 10000,
  timeout: 20000
});
