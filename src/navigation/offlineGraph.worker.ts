import { validateGraph, calculateGraphRoute, type Point, type Avoid } from './offlineGraph';
self.onmessage = (e: MessageEvent<{graph:unknown;points:Point[];avoid:Avoid[]}>) => {
  try { self.postMessage(calculateGraphRoute(validateGraph(e.data.graph), e.data.points, e.data.avoid)); }
  catch { self.postMessage(null); }
};
