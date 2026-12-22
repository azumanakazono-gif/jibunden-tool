import {DB_NAME,DB_ROLE} from './config.mjs';
let db;
export async function getInterviewPool(){
  const url=process.env.JIBUNDEN_HEARING_DATABASE_URL||'';
  const endpoint=new URL(url);
  const expectedHost=process.env.JIBUNDEN_HEARING_DATABASE_HOST;
  if(endpoint.protocol!=='postgresql:'||endpoint.pathname!=='/'+DB_NAME||decodeURIComponent(endpoint.username)!==DB_ROLE||!endpoint.password||
    !expectedHost||endpoint.hostname!==expectedHost||!/^[a-z0-9.-]+\.(aws|azure)\.neon\.tech$/i.test(expectedHost)||
    !['','5432'].includes(endpoint.port))throw Error('DB_NOT_CONFIGURED');
  // Do not let connection-string SSL options override verified TLS or set unsafe driver options.
  endpoint.search='';

  if(!db){
    const {default:pg}=await import('pg');
    db ??= new pg.Pool({connectionString:endpoint.href,ssl:{rejectUnauthorized:true},max:3,connectionTimeoutMillis:5000,idleTimeoutMillis:10000});
  }
  const check=await db.query(`SELECT current_database() AS db, r.rolsuper,r.rolcreaterole,r.rolcreatedb,r.rolbypassrls, (SELECT coalesce(bool_or(pg_has_role(current_user,x.oid,'member')),false) FROM pg_roles x WHERE x.rolname IN ('neon_superuser','pg_write_all_data','pg_read_all_data')) AS elevated, (has_schema_privilege(current_user,'jibunden_hearing','CREATE') OR has_schema_privilege(current_user,'public','CREATE')) AS ddl,
    current_user AS runtime_role,
    has_table_privilege(current_user,'jibunden_hearing.settings','SELECT') AS may_read,
    has_table_privilege(current_user,'jibunden_hearing.settings','INSERT') AS may_insert,
    has_table_privilege(current_user,'jibunden_hearing.settings','UPDATE') AS may_update,
    has_table_privilege(current_user,'jibunden_hearing.settings','DELETE,TRUNCATE') AS may_remove,
    (has_table_privilege(current_user,'jibunden_hearing.access_grants','INSERT,UPDATE,DELETE,TRUNCATE') OR has_table_privilege(current_user,'jibunden_hearing.proposals','INSERT,UPDATE,DELETE,TRUNCATE') OR has_table_privilege(current_user,'public.staff_registry','INSERT,UPDATE,DELETE,TRUNCATE')) AS may_share
    FROM pg_roles r WHERE r.rolname=current_user`);
  const can=check.rows[0];
  if(!can||can.db!==DB_NAME||can.rolsuper||can.rolcreaterole||can.rolcreatedb||can.rolbypassrls||can.elevated||can.ddl||can.runtime_role!==DB_ROLE||!can.may_read||!can.may_insert||!can.may_update||can.may_remove||can.may_share)throw Error('DB_ROLE_REJECTED');
  return db;
}
