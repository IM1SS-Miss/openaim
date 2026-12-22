'use strict';

// Route pauses can be shorter than the transition down and up. Only start
// a stationary crouch at an actual stop, never during the last braking step.
function stoppedForCrouch(actor, now) {
  const { strafe, cross } = actor.behavior;
  if (strafe?.phase !== undefined) return strafe.phase === 'wait';
  if (!cross) return actor.moving !== true;
  return actor.moving !== true && cross.air !== 1 && cross.speed === 0 &&
    (cross.pauseUntil > now || actor.combatHold === 1);
}

function holdRoute(actor) {
  const state = actor.behavior.studioCrouch;
  return state?.still === true && state.born === actor.bornTick && actor.behavior.cross.air !== 1 &&
    (state.low === true || state.amount > 0);
}

// Adapt the two shipped bundles at serve time, keeping flash triggers and
// respawn handling ahead of the movement gate. Apply both changes together.
function adaptBehavior(source) {
  const start = 'const strafe=actor.behavior.strafe,still=strafe?.phase!==void 0?strafe.phase==="wait":actor.moving!==true;';
  const resume = 'const s=e.combatHold===1;if(r.index>=n.waypoints.length)';
  if ([start, resume].some(key => source.split(key).length !== 2)) return source;
  return [stoppedForCrouch, holdRoute].join('\n') + '\n' + source
    .replace(start, 'const still=stoppedForCrouch(actor,ctx.elapsed);')
    .replace(resume, 'if(holdRoute(e))return;' + resume);
}

// A pooled skin may be reused immediately after death. Discard the old fade
// and direction before sampling the next life, including a same-tick respawn.
function adaptRenderer(source) {
  const anchor = 'function aimDirBlend(entry,H,obj,prior,frac){';
  if (source.includes('/* fresh-bot-pose */') || source.split(anchor).length !== 2) return source;
  return source.replace(anchor, anchor + `
 /* fresh-bot-pose */
 if(entry.__poseBorn!==H.bornTick){
   entry.__poseBorn=H.bornTick;
   entry.__aimSmooth=entry.__aimDir=entry.__ccLast=null;
   const skin=entry.mesh?.skin;
   if(skin){
     skin.__aimFade=null;
     skin.posed=null;
     if(skin.__aimPresentedRing)skin.__aimPresentedRing.cur=null;
   }
 }
`);
}

module.exports = { adaptBehavior, adaptRenderer };
