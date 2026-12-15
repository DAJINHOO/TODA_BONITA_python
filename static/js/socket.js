export const socket = io({
  autoConnect: false,
  transports: ['polling'],
  upgrade: false,
  reconnectionDelay: 2000,
  reconnectionDelayMax: 10000,
  timeout: 20000
});
