// Publishing slots (config.json "schedule"): at each IST hour, one post per listed category.
// A category's first slot of the day uses its id as the state key (e.g. "india-world"); a later slot of the same
// category gets "<id>@<hour>" (e.g. "india-world@19"), so the evening edition is a separate, fresh post.
export function slots(cfg) {
  return cfg.schedule?.length ? cfg.schedule : [{ hour: cfg.publishAfterHourIST ?? 13, categories: cfg.categories.map(c => c.id) }];
}
export function jobs(cfg) {
  const seen = new Set(), out = [];
  for (const s of [...slots(cfg)].sort((a, b) => a.hour - b.hour)) for (const id of s.categories) {
    const cat = cfg.categories.find(c => c.id === id); if (!cat) continue;
    out.push({ key: seen.has(id) ? `${id}@${s.hour}` : id, hour: s.hour, cat }); seen.add(id);
  }
  return out;
}
// Jobs whose slot has started by this IST hour (all of them when forced).
export const dueJobs = (cfg, hour, force = false) => jobs(cfg).filter(j => force || hour >= j.hour);
export const firstHour = cfg => Math.min(...slots(cfg).map(s => s.hour));
