'use strict';

// Keep the simulation and renderer on the same smoke definition. The Web
// asset set has no cage volume. Use a supported cloud with the Studio lifetime
// and flag the approximation in Studio and round evidence.
function webSmoke(node) {
  if (node.agent !== 'cypher') return node;
  return { ...node, agent: 'omen', life: node.life > 0 ? node.life : 6.4 };
}

function adaptSimulation(src) {
  const start = '$.seconds>0&&(n.blindFrom=eA,n.blindUntil=eA+$.seconds)';
  const expand = 'if(D<A.expandTicks)return Gg(A.spec.expandCurve,D/A.expandTicks);';
  const filter = '.filter(g=>g.kind==="smoke").slice(0,_C)';
  if (src.includes('/* training-effects-v1 */') || src.split(start).length !== 2 ||
      src.split(expand).length !== 2 || src.split(filter).length !== 3) return src;
  return '/* training-effects-v1 */\n' + webSmoke.toString() + '\n' + src
    .replace(start, '$.seconds>0&&eA+$.seconds>(n.blindUntil??-Infinity)&&(n.blindFrom=eA,n.blindUntil=eA+$.seconds)')
    .replace(expand, 'if(D<A.expandTicks&&D<A.lifeTicks)return Gg(A.spec.expandCurve,D/Math.min(A.expandTicks,A.lifeTicks));')
    .replaceAll(filter, filter + '.map(webSmoke)');
}

function adaptLoop(src) {
  const show = 'he.agent!=="reyna"&&he.blocked!=="destroyed"&&(D={source:he.source,seconds:he.seconds,at:he.tick*ve';
  if (src.split(show).length !== 2) return src;
  // The visual clock uses seconds since the event tick. Do not let a blocked
  // or shorter flash truncate an overlay whose expiry is still later.
  return src.replace(show, () => 'he.agent!=="reyna"&&he.blocked!=="destroyed"&&' +
    '(!D||he.tick*ve<D.at||he.tick*ve>=D.at+D.seconds||he.tick*ve+he.seconds>D.at+D.seconds)' +
    '&&(D={source:he.source,seconds:he.seconds,at:he.tick*ve');
}
module.exports = { adaptLoop, adaptSimulation };
