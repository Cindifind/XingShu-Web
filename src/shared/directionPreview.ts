import type {GamePlayerSnapshot,GameSnapshot} from './api';
import type {ResolvedBoardNode} from './boardEngine';
import client from './moveArrow.json';

const plans:Record<number,number[]>=client.plans;
export const directionTimes:Record<number,number>=client.times;
type Edge={from:number;to:number;roots:Set<number>;ends:Set<number>};
type Segment={edge:Edge;parents:Set<Segment>};

// Keep incoming edges at each depth. A loop may visit a land more than once,
// and two legal directions can merge before reaching the same terminal.
export function directionPreview(game:Pick<GameSnapshot,'mapGraph'|'upgradePlan'|'mode'>,
    nodes:ResolvedBoardNode[],me:GamePlayerSnapshot,start:number,choices:number[],steps:number,suggest:boolean){
  const lands=new Map(nodes.map(n=>[n.id,n]));
  const star=me.lv??me.star??0;
  const cost=plans[game.upgradePlan]?.[star];
  const eligible=suggest && game.mode!==7 && star<3 && cost!=null && (me.gold??0)>=cost;
  const edges=new Map<string,Edge>();
  const ends=new Set<number>(),recommended=new Set<number>(),upgrades=new Set<number>();
  for(const root of choices){
    let layer=new Map<string,Segment>();
    function add(from:number,to:number,parent?:Segment){
      const key=from+'/'+to;
      let edge=edges.get(key);
      if(!edge){
        edge={from,to,roots:new Set(),ends:new Set()};
        edges.set(key,edge);
      }
      edge.roots.add(root);
      let seg=layer.get(key);
      if(!seg){seg={edge,parents:new Set()};layer.set(key,seg)}
      if(parent)seg.parents.add(parent);
    }
    if(!Number.isSafeInteger(steps)||steps<=0)continue;
    add(start,root);
    for(let left=steps-1;left>=0 && layer.size;left--){
      const current=layer;
      layer=new Map();
      for(const seg of current.values()){
        const {from,to}=seg.edge;
        const land=lands.get(to);
        const own=me.beBornNodeId!=null?me.beBornNodeId===to:me.slot!=null && me.slot===land?.spawn;
        if(eligible && (land?.type===2 || land?.type===1 && (own || !left))){
          recommended.add(root);
          upgrades.add(to);
        }
        if(!left){
          ends.add(to);
          const ancestors=new Set([seg]);
          for(const s of ancestors){
            s.edge.ends.add(to);
            for(const p of s.parents)ancestors.add(p);
          }
        }else{
          // Some scenes omit outgoing edges for node 0, just like moveCandidates.
          const graph=game.mapGraph??{};
          const adjacent=graph[to]?.length?graph[to]:Object.keys(graph).map(Number).filter(n=>graph[n].includes(to));
          for(const id of adjacent){
            if(id!==from && id!==to)add(to,id,seg);
          }
        }
      }
    }
  }
  return {edges:[...edges.values()],ends,recommended,upgrades,star};
}
