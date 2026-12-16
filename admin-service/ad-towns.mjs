// Only accept the campaign list returned by Meta for this report.
export async function adTowns(db, range, campaigns) {
 try {
  const {rows}=await db.query(`
    SELECT town, distance_km AS km, count(*)::int AS visits
    FROM meta_ad_visits
    WHERE created_at >= $1 AND created_at < $2 AND campaign_id = ANY($3::text[])
    GROUP BY town,distance_km ORDER BY visits DESC,town,distance_km`,
    [range.since,range.until,campaigns.map(c=>c.id)]);
  const report={inside:0,outside:0,unknown:0,towns:[]};
  for(const row of rows){
   if(!row.town || !Number.isFinite(row.km)){report.unknown+=row.visits;continue;}
   const inside=row.km<=40;
   report[inside?'inside':'outside']+=row.visits;
   report.towns.push({...row,inside});
  }
  return report;
 } catch(error) {
  // The storefront runs the migration independently of the ADMIN release.
  console.warn('Ad town report unavailable',error.code);
  return null;
 }
}
