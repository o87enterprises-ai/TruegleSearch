// Daily database backup: pull a dump from the backend, keep it in a private R2
// bucket. One object per weekday, so nothing is ever older than 7 days.
export default {
  async scheduled(event, env) {
    const res = await fetch('https://api.truegle.info/api/cron/db-backup', {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    if (!res.ok) throw new Error(`backup failed: HTTP ${res.status}`);
    const dump = await res.arrayBuffer();
    // pg_dump's custom format starts "PGDMP"; anything else is not a backup.
    if (new TextDecoder().decode(dump.slice(0, 5)) !== 'PGDMP') throw new Error('not a dump');
    const day = new Date(event.scheduledTime).getUTCDay();
    await env.BACKUPS.put(`truegle-${day}.dump`, dump);
  },
};
