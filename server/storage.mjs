// One revision protects the whole room, including both private hands.
// A heartbeat is independent, so waiting for a friend never invalidates a move.
export function roomStore(sql){
  const read='SELECT code, revision, host, guest, seen_host, seen_guest, expires, ';
  return {
    get(code,version=-1,now=Date.now()){
      // Even a current client needs the full row when its clock just ran
      // out. Legacy rooms have no deadline and remain untimed.
      return sql.first(read+`CASE WHEN revision = ? AND NOT COALESCE(json_extract(payload,'$.deadline') <= ?,0)
        THEN NULL ELSE payload END AS payload FROM rooms WHERE code = ?`,version,now,code);
    },
    byHost(host){
      return sql.first(read+'payload FROM rooms WHERE host = ?',host);
    },
    insert(row){
      return sql.write('INSERT OR IGNORE INTO rooms (code,revision,host,guest,seen_host,seen_guest,expires,payload) VALUES (?,?,?,NULL,?,0,?,?)',
        row.code,row.revision,row.host,row.seen_host,row.expires,row.payload);
    },
    update(row,expected,now){
      return sql.write('UPDATE rooms SET revision=?,guest=?,seen_host=max(seen_host,?),seen_guest=max(seen_guest,?),expires=?,payload=? WHERE code=? AND revision=? AND expires>?',
        row.revision,row.guest,row.seen_host,row.seen_guest,row.expires,row.payload,row.code,expected,now);
    },
    ping(row,seat,now){
      const field=seat?'seen_guest':'seen_host';
      return sql.write('UPDATE rooms SET '+field+'=? WHERE code=? AND '+field+'<? AND revision=?',now,row.code,now-10000,row.revision);
    },
    remove(row){
      return sql.write('DELETE FROM rooms WHERE code=? AND revision=?',row.code,row.revision);
    },
    async clean(now){
      await sql.write('DELETE FROM rooms WHERE expires<=?',now);
      await sql.write('DELETE FROM room_limits WHERE expires<=?',now);
    },
    async allow(bucket,expires,max){
      const hit=await sql.first('INSERT INTO room_limits (bucket,attempts,expires) VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts',bucket,expires);
      return hit.attempts<=max;
    }
  };
}
export function cloudStore(db){
  return roomStore({
    first:(query,...args)=>db.prepare(query).bind(...args).first(),
    async write(query,...args){
      const result=await db.prepare(query).bind(...args).run();
      return result.meta.changes;
    }
  });
}
