// MoonDrive graph v1: directed, already legally traversable car edges and compiled turn restrictions.
// A tile archive is NOT a routing graph. Never infer routing edges from rendering tiles.
export type Point = [number, number];
export type Avoid = 'toll' | 'ferry' | 'motorway' | 'unpaved';
export interface GraphEdge { from: number; to: number; seconds: number; name?: string; flags?: Avoid[] }
export interface RoadGraph {
  format: 'moondrive-routing-v1';
  name: string;
  nodes: Point[];
  edges: GraphEdge[];
  forbiddenTurns: [number, number][];
}
export const MAX_GRAPH_BYTES = 12 * 1024 * 1024;
const valid = (p: unknown): p is Point => Array.isArray(p) && p.length === 2 &&
  typeof p[0] === 'number' && typeof p[1] === 'number' && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
  Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
const flags: Avoid[] = ['toll', 'ferry', 'motorway', 'unpaved'];
export function validateGraph(value: unknown): RoadGraph {
  const g = value as RoadGraph;
  if (!g || g.format !== 'moondrive-routing-v1' || typeof g.name !== 'string' || !g.name.trim() ||
      !Array.isArray(g.nodes) || g.nodes.length < 2 || g.nodes.length > 60_000 || !g.nodes.every(valid) ||
      !Array.isArray(g.edges) || !g.edges.length || g.edges.length > 160_000 ||
      !Array.isArray(g.forbiddenTurns) || g.forbiddenTurns.length > 200_000) throw new Error('Invalid routing graph');
  const index = (n: unknown, size: number) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < size;
  for (const e of g.edges) {
    if (!e || !index(e.from, g.nodes.length) || !index(e.to, g.nodes.length) || e.from === e.to ||
        !Number.isFinite(e.seconds) || e.seconds <= 0 || e.seconds > 86_400 ||
        (e.name !== undefined && (typeof e.name !== 'string' || e.name.length > 200)) ||
        (e.flags && (!Array.isArray(e.flags) || e.flags.some(f => !flags.includes(f))))) throw new Error('Invalid graph edge');
  }
  for (const pair of g.forbiddenTurns) {
    if (!Array.isArray(pair) || pair.length !== 2 || !index(pair[0], g.edges.length) ||
      !index(pair[1], g.edges.length) || g.edges[pair[0]].to !== g.edges[pair[1]].from) throw new Error('Invalid restricted turn');
  }
  return g;
}
function distance(a: Point, b: Point): number {
  const r = Math.PI / 180, dLat = (b[0] - a[0])*r, dLon = (b[1]-a[1])*r;
  const h = Math.sin(dLat/2)**2 + Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dLon/2)**2;
  return 12_742_000*Math.asin(Math.sqrt(Math.min(1, Math.max(0,h))));
}
function bearing(a: Point,b: Point): number {
  const r=Math.PI/180, d=(b[1]-a[1])*r;
  return Math.atan2(Math.sin(d)*Math.cos(b[0]*r), Math.cos(a[0]*r)*Math.sin(b[0]*r)-Math.sin(a[0]*r)*Math.cos(b[0]*r)*Math.cos(d))/r;
}
type Item = [number, number]; // seconds, edge index
class Heap {
  data: Item[] = [];
  push(item: Item) {
    const a=this.data; let i=a.length; a.push(item);
    while (i>0) {const p=(i-1)>>1; if (a[p][0]<=item[0]) break; a[i]=a[p]; i=p;} a[i]=item;
  }
  pop(): Item | undefined {
    const a=this.data, top=a[0], last=a.pop();
    if (a.length && last) {let i=0; while (i*2+1<a.length) {let c=i*2+1; if(c+1<a.length&&a[c+1][0]<a[c][0]) c++; if(a[c][0]>=last[0]) break; a[i]=a[c]; i=c;} a[i]=last;}
    return top;
  }
}
export interface GraphRoute { coords: Point[]; seconds: number; meters: number; steps: {type:string; modifier?:string; streetName:string; distanceMeters:number; cumDistanceM:number; location:Point}[] }
export function calculateGraphRoute(graph: RoadGraph, points: Point[], avoid: Avoid[] = []): GraphRoute | null {
  const {nodes, edges, forbiddenTurns}=graph;
  if (points.length<2 || points.length>12 || !points.every(valid)) return null;
  const outgoing: number[][]=Array.from({length:nodes.length},()=>[]);
  const connected=new Uint8Array(nodes.length);
  edges.forEach((e,i)=>{if (!(e.flags??[]).some(f=>avoid.includes(f))) {outgoing[e.from].push(i); connected[e.from]=connected[e.to]=1;}});
  const banned=new Set(forbiddenTurns.map(([a,b])=>a*edges.length+b));
  const nearest=(p:Point)=>{let best=-1, d=80; for(let i=0;i<nodes.length;i++){if(!connected[i])continue; const x=distance(p,nodes[i]); if(x<d){d=x;best=i;}}return best;};
  const chosen=points.map(nearest);
  if(chosen.some(i=>i<0)) return null;
  // State is incoming directed edge, not the node: enforce forbidden turns, including at waypoints.
  const path: number[]=[];
  let previous=-1, seconds=0;
  for(let leg=1;leg<chosen.length;leg++){
    const source=chosen[leg-1], goal=chosen[leg];
    if(source===goal) continue;
    const cost=new Float64Array(edges.length); cost.fill(Infinity);
    const parent=new Int32Array(edges.length); parent.fill(-1);
    const queue=new Heap();
    for(const i of outgoing[source]){
      if(previous>=0&&banned.has(previous*edges.length+i))continue;
      cost[i]=edges[i].seconds; queue.push([cost[i],i]);
    }
    let finish=-1, visited=0;
    while(queue.data.length && visited++<400_000){
      const [time,i]=queue.pop()!;
      if(time!==cost[i])continue;
      const e=edges[i]; if(e.to===goal){finish=i;break;}
      for(const j of outgoing[e.to]){
        if(banned.has(i*edges.length+j))continue;
        const next=time+edges[j].seconds;
        if(next>=cost[j])continue;
        cost[j]=next;parent[j]=i;queue.push([next,j]);
      }
    }
    if(finish<0)return null;
    seconds+=cost[finish];previous=finish;
    const reverse:number[]=[];for(let i=finish;i>=0;i=parent[i])reverse.push(i);
    for(let i=reverse.length-1;i>=0;i--)path.push(reverse[i]);
  }
  if(!path.length)return null;
  const coords:Point[]=[nodes[edges[path[0]].from]];
  const steps:GraphRoute['steps']=[{type:'depart',streetName:edges[path[0]].name??'',distanceMeters:0,cumDistanceM:0,location:coords[0]}];
  let meters=0;
  path.forEach((id,i)=>{
    const e=edges[id],a=nodes[e.from],b=nodes[e.to];
    if(i>0){
      const prev=edges[path[i-1]], delta=((bearing(a,b)-bearing(nodes[prev.from],a)+540)%360)-180;
      if(Math.abs(delta)>=35 || (e.name??'')!==(prev.name??'')){
        const step=steps[steps.length-1];step.distanceMeters=meters-step.cumDistanceM;
        steps.push({type:Math.abs(delta)>=35?'turn':'continue',modifier:Math.abs(delta)>=145?'uturn':Math.abs(delta)<35?'straight':delta>0?'right':'left',streetName:e.name??'',distanceMeters:0,cumDistanceM:meters,location:a});
      }
    }
    meters+=distance(a,b);coords.push(b);
  });
  const last=steps[steps.length-1];last.distanceMeters=meters-last.cumDistanceM;
  steps.push({type:'arrive',streetName:'',distanceMeters:0,cumDistanceM:meters,location:coords[coords.length-1]});
  return {coords, seconds, meters, steps};
}
