/* Calendar arithmetic uses ISO dates only. The caller supplies today's CST date. */
export function shift(day, days) {
  return new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10)
}
export function monday(day) {
  return shift(day, -((new Date(day).getUTCDay() + 6) % 7))
}
export function latestWeeks(db, id) {
  const result = new Map()
  for (const row of db.weekly || []) {
    if (row.device_id === id && (result.get(row.day)?.id || 0) < row.id) result.set(row.day, row)
  }
  return result
}
export function ruleAt(db, id, day) {
  const rules = (db.week_rules || []).filter(r => r.device_id === id).sort((a,b) => a.id-b.id)
  // The initial setting is also used for backfilled weeks.
  return rules.filter(r => r.day <= day).pop() || rules[0]
}
export function rangeFor(rule, day) {
  const month = Number(day.slice(5,7))
  const transition = typeof rule.transition_months==='string'?JSON.parse(rule.transition_months):rule.transition_months
  if(transition?.includes(month))return {rule_id:rule.id,season:'过渡季',lower:rule.transition_min,upper:rule.transition_max}
  const winter = (month-rule.winter_from+12)%12 < (rule.summer_from-rule.winter_from+12)%12
  return {
    rule_id:rule.id,season:winter?'冬季':'夏季',
    lower:winter?rule.winter_min:rule.summer_min,
    upper:winter?rule.winter_max:rule.summer_max
  }
}
export function weekInfo(db, id, day, readings=latestWeeks(db,id)) {
  const rule = ruleAt(db,id,day)
  if (!rule) return null
  const limits = rangeFor(rule,day)
  const values = []
  for(let i=1;i<=4;i++){
    const prev = readings.get(shift(day,-7*i))
    if (prev && prev.rule_id===rule.id && prev.season===limits.season && prev.status==='正常') values.push(prev.value)
  }
  values.sort((a,b)=>a-b)
  const n = values.length
  const baseline = n ? (values[(n-1)>>1]+values[n>>1])/2 : (limits.lower+limits.upper)/2
  return {...limits,baseline:Number(baseline.toFixed(3)),refs:n}
}
export function judgment(value, limits) {
  return value>limits.upper?'偏高':value<limits.lower?'偏低':'正常'
}
