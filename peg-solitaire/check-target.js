import { reachable } from './reachability.js';

self.onmessage = ({ data }) => {
  self.postMessage(reachable(data.variant, data.target, data.opening));
};
