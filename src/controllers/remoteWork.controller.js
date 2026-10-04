const { queryAsTenant } = require('../config/db');
const { notify } = require('../utils/notify');
const { logActivity } = require('../utils/logActivity');

async function listRemoteWorkRequests(req, res) {
  let { employeeId } = req.query;
  const { status } = req.query;

  const canViewAll = req.auth.permissions.includes('*') || req.auth.permissions.includes('remote_work.approve');
  if (!canViewAll) employeeId = req.auth.employeeId;

  const conditions = [];
  const params = [];
  if (employeeId) { params.push(employeeId); conditions.push(`rw.employee_id = $${params.length}`); }
  if (status) { params.push(status); conditions.push(`rw.status = $${params.length}`); }
  const whereClause = conditions.length ? `where ${conditions.join(' and ')}` : '';

  try {
    const result = await queryAsTenant(
      req.tenantContext,
      `select rw.id, rw.start_date, rw.end_date, rw.reason, rw.status, rw.created_at,
              u.full_name as employee_name
       from remote_work_requests rw
       join employees e on e.id = rw.employee_id
       join users u on u.id = e.user_id
       ${whereClause}
       order by rw.created_at desc`,
      params
    );
    res.json({ requests: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch remote work requests' });
  }
}

async function createRemoteWorkRequest(req, res) {
  const { startDate, endDate, reason } = req.body;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate are required' });
  if (!req.auth.employeeId) return res.status(400).json({ error: 'No employee record linked to this account' });

  try {
    const result = await queryAsTenant(
      req.tenantContext,
      `insert into remote_work_requests (company_id, employee_id, start_date, end_date, reason)
       values ($1, $2, $3, $4, $5)
       returning id, start_date, end_date, reason, status, created_at`,
      [req.tenantContext.companyId, req.auth.employeeId, startDate, endDate, reason || null]
    );
    res.status(201).json({ request: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to submit remote work request' });
  }
}

async function updateRemoteWorkStatus(req, res) {
  const { id } = req.params;
  const { status } = req.body;
  if (!['approved', 'rejected', 'cancelled'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  try {
    const result = await queryAsTenant(
      req.tenantContext,
      `update remote_work_requests set status = $1, approved_by = $2 where id = $3
       returning id, status, employee_id, start_date, end_date`,
      [status, req.auth.employeeId || null, id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Request not found' });

    const row = result.rows[0];
    const employeeUser = await queryAsTenant(req.tenantContext, `select user_id from employees where id = $1`, [row.employee_id]);
    if (employeeUser.rows[0]) {
      await notify({
        companyId: req.tenantContext.companyId,
        userId: employeeUser.rows[0].user_id,
        title: `Remote work request ${status}`,
        body: `${row.start_date} to ${row.end_date}`,
      });
    }
    await logActivity({
      companyId: req.tenantContext.companyId,
      userId: req.auth.userId,
      action: `${status} remote work request`,
      entity: 'remote_work_request',
      entityId: id,
    });

    res.json({ request: row });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update remote work request' });
  }
}

module.exports = { listRemoteWorkRequests, createRemoteWorkRequest, updateRemoteWorkStatus };
