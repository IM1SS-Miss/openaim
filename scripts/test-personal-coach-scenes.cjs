const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const scenes = require("../app/personal-coach-scenes.cjs");

const model = require("../app/personal-coach-model.cjs");
const { createHash } = require("node:crypto");

// --check does not write a training set. Use tracked source files even on a fresh checkout.
const set = { items: [], scenes: {} };
for (const { file } of scenes.catalog) {
  if (!file) continue;
  const raw = fs.readFileSync(path.join(__dirname, "..", "scenarios", file), "utf8");
  const { item, scene } = JSON.parse(raw.replace(/^\uFEFF/, ""));
  if (typeof scene.doc !== "string") scene.doc = JSON.stringify(scene.doc);
  set.items.push(item);
  set.scenes[item.shareCode] = scene;
}

test("all five abilities have a documented candidate or an explicit gap, with pinned source facts", () => {
  assert.deepEqual(scenes.catalog.map(x => x.ability).sort(), ["duel", "movement", "placement", "preaim", "tracking"]);
  for (const e of scenes.catalog) {
    assert.ok(e.goal && e.limit && e.metric && e.unit && e.version > 0);
    if (!e.file) { assert.equal(e.reviewed, false); continue; }
    const source = set.scenes[e.shareCode];
    const item = set.items.find(x => x.shareCode === e.shareCode);
    const { rules, environment } = JSON.parse(source.doc);
    assert.equal(createHash("sha256").update(source.doc).digest("hex"), e.digest, e.file);
    assert.equal(source.sceneHash ?? null, e.sceneHash);
    assert.equal(source.authorNickname, e.author);
    assert.equal(item.mapId, e.mapId);
    assert.equal(environment.map ?? null, e.mapId);
    assert.equal(item.type, e.type);
    assert.equal(rules.scoring, e.scoring);
    assert.equal(rules.duration, e.durationSec);
    assert.equal(rules.playerMovable, e.playerMovable);
    assert.equal(rules.weapon, e.weapon);
    if (e.ability === "tracking") assert.equal(rules.trackNoFire, true);
  }
});

test("reviewed placement and duel candidates admit initial and same-version retest", () => {
  for (const ability of ["placement", "duel"]) {
    const initial = scenes.selectBaseline(set, ability, "initial");
    assert.ok(initial.scene, ability);
    const data = model.empty();
    data.scenes.push(initial.scene);
    assert.doesNotThrow(() => model.validate(data));
    assert.equal(initial.metric, "accuracy");
    assert.equal(initial.conditions.engine, "web");
    assert.equal(initial.conditions.durationSec, 60);
    const retest = scenes.selectBaseline(set, ability, "retest", initial.scene);
    assert.deepEqual(retest, initial);
  }
});

test("tracking, preaim and movement remain explicit gaps", () => {
  assert.equal(scenes.selectBaseline(set, "tracking", "initial").reason, "not-reviewed");
  assert.equal(scenes.selectBaseline(set, "preaim", "initial").reason, "not-reviewed");
  assert.equal(scenes.selectBaseline(set, "movement", "initial").reason, "no-scene");
});

test("a review flag supplied by a workshop scene or an imported record is insufficient", () => {
  const copy = structuredClone(set);
  const entry = scenes.catalog.find(x => x.ability === "preaim");
  copy.scenes[entry.shareCode].reviewed = true;
  for (const phase of ["initial", "retest"]) {
    assert.equal(scenes.selectBaseline(copy, "preaim", phase, { reviewed: true }).reason, "not-reviewed");
  }
  const { scene, conditions } = scenes.selectBaseline(set, "placement", "initial");
  assert.equal(scenes.matchesReview({ ...scene, reviewed: false }, conditions), false);
  assert.equal(scenes.matchesReview({ ...scene, shareCode: "community", reviewed: true }, conditions), false);
  assert.equal(scenes.selectBaseline(set, "placement", "retest").reason, "baseline-mismatch");
  assert.equal(scenes.selectBaseline(set, "placement", "practice").reason, "invalid-phase");
});

test("replacing the document without changing its upstream hash blocks both phases", () => {
  const { scene } = scenes.selectBaseline(set, "duel", "initial");
  const copy = structuredClone(set);
  const src = copy.scenes[scene.shareCode];
  const doc = JSON.parse(src.doc);
  doc.rules.duration = 120;
  src.doc = JSON.stringify(doc);
  for (const phase of ["initial", "retest"]) {
    assert.equal(scenes.selectBaseline(copy, "duel", phase, scene).reason, "scene-changed");
  }
  delete copy.scenes[scene.shareCode];
  assert.equal(scenes.selectBaseline(copy, "duel", "initial").reason, "missing-or-duplicate");
});

test("source metadata, digest and scene version are pinned", () => {
  const initial = scenes.selectBaseline(set, "placement", "initial");
  const copy = structuredClone(set);
  copy.scenes[initial.scene.shareCode].sceneHash = "changed";
  assert.equal(scenes.selectBaseline(copy, "placement", "initial").reason, "scene-changed");
  const duplicate = structuredClone(set);
  duplicate.items.push(duplicate.items.find(item => item.shareCode === initial.scene.shareCode));
  assert.equal(scenes.selectBaseline(duplicate, "placement", "initial").reason, "missing-or-duplicate");
  assert.equal(scenes.selectBaseline(set, "placement", "retest", {
    ...initial.scene, version: 2,
  }).reason, "baseline-mismatch");
});

test("reviewed scene snapshots reject mismatched conditions", () => {
  const initial = scenes.selectBaseline(set, "duel", "initial");
  assert.equal(scenes.matchesReview(initial.scene, initial.conditions), true);
  assert.equal(scenes.matchesReview(initial.scene, {
    ...initial.conditions, weapon: "phantom",
  }), false);
  assert.equal(scenes.matchesReview({
    ...initial.scene, version: 2,
  }, initial.conditions), false);
});
