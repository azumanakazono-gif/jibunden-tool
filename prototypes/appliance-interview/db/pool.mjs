let db;
export async function getInterviewPool(){
  const url=process.env.JIBUNDEN_HEARING_DATABASE_URL||'';
  if(!url.startsWith('postgresql://')||new URL(url).pathname!=='/jibunden_interview_preview')throw Error('DB_NOT_CONFIGURED');
  if(!db){
    const {default:pg}=await import('pg');
    db ??= new pg.Pool({connectionString:url,ssl:{rejectUnauthorized:true},max:3,connectionTimeoutMillis:5000,idleTimeoutMillis:10000});
  }
  const check=await db.query(`SELECT current_database() AS db, r.rolsuper,r.rolcreaterole,r.rolcreatedb,r.rolbypassrls, (SELECT coalesce(bool_or(pg_has_role(current_user,x.oid,'member')),false) FROM pg_roles x WHERE x.rolname IN ('neon_superuser','pg_write_all_data','pg_read_all_data')) AS elevated, has_schema_privilege(current_user,'jibunden_hearing','CREATE') AS ddl,
    current_user AS runtime_role,
    has_table_privilege(current_user,'jibunden_hearing.settings','SELECT') AS may_read,
    has_table_privilege(current_user,'jibunden_hearing.settings','INSERT') AS may_insert,
    has_table_privilege(current_user,'jibunden_hearing.settings','UPDATE') AS may_update,
    has_table_privilege(current_user,'jibunden_hearing.settings','DELETE,TRUNCATE') AS may_remove,
    has_table_privilege(current_user,'jibunden_hearing.access_grants','INSERT,UPDATE,DELETE,TRUNCATE') AS may_share
    FROM pg_roles r WHERE r.rolname=current_user`);
  const can=check.rows[0];
  if(!can||can.db!=='jibunden_interview_preview'||can.rolsuper||can.rolcreaterole||can.rolcreatedb||can.rolbypassrls||can.elevated||can.ddl||can.runtime_role!=='jibunden_hearing_preview_runtime'||!can.may_read||!can.may_insert||!can.may_update||can.may_remove||can.may_share)throw Error('DB_ROLE_REJECTED');
  return db;
}
