const { queryAsTenant } = require('../config/db');
const { notify } = require('../utils/notify');
const { logActivity } = require('../utils/logActivity');

async function listOvertimeRequests(req, res) {
  let { employeeId } = req.query;
  const { status } = req.query;

  const canViewAll = req.auth.permissions.includes('*') || req.auth.permissions.includes('overtime.approve');
  if (!canViewAll) employeeId = req.auth.employeeId;

  const conditions = [];
  const params = [];
  if (employeeId) { params.push(employeeId); conditions.push(`ot.employee_id = $${params.length}`); }
  if (status) { params.push(status); conditions.push(`ot.status = $${params.length}`); }
  const whereClause = conditions.length ? `where ${conditions.join(' and ')}` : '';

  try {
    const result = await queryAsTenant(
      req.tenantContext,
      `select ot.id, ot.work_date, ot.hours, ot.hourly_rate, ot.reason, ot.status, ot.created_at,
              u.full_name as employee_name,
              (ot.hours * coalesce(ot.hourly_rate, 0)) as estimated_pay
       from overtime_requests ot
       join employees e on e.id = ot.employee_id
       join users u on u.id = e.user_id
       ${whereClause}
       order by ot.created_at desc`,
      params
    );
    res.json({ requests: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch overtime requests' });
  }
}

async function createOvertimeRequest(req, res) {
  const { workDate, hours, reason } = req.body;
  if (!workDate || !hours) return res.status(400).json({ error: 'workDate and hours are required' });
  if (!req.auth.employeeId) return res.status(400).json({ error: 'No employee record linked to this account' });

  try {
    const result = await queryAsTenant(
      req.tenantContext,
      `insert into overtime_requests (company_id, employee_id, work_date, hours, reason)
       values ($1, $2, $3, $4, $5)
       returning id, work_date, hours, reason, status, created_at`,
      [req.tenantContext.companyId, req.auth.employeeId, workDate, hours, reason || null]
    );
    res.status(201).json({ request: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to submit overtime request' });
  }
}

/**
 * Admin sets status AND, when approving, can set the hourly rate that
 * determines the estimated pay shown back to the employee.
 */
async function updateOvertimeStatus(req, res) {
  const { id } = req.params;
  const { status, hourlyRate } = req.body;
  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  try {
    const result = await queryAsTenant(
      req.tenantContext,
      `update overtime_requests
       set status = $1, approved_by = $2, hourly_rate = coalesce($3, hourly_rate)
       where id = $4
       returning id, status, hours, hourly_rate, employee_id, work_date`,
      [status, req.auth.employeeId || null, hourlyRate || null, id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Request not found' });

    const row = result.rows[0];
    const employeeUser = await queryAsTenant(req.tenantContext, `select user_id from employees where id = $1`, [row.employee_id]);
    if (employeeUser.rows[0]) {
      await notify({
        companyId: req.tenantContext.companyId,
        userId: employeeUser.rows[0].user_id,
        title: `Overtime request ${status}`,
        body: `${row.hours}h on ${row.work_date}`,
      });
    }
    await logActivity({
      companyId: req.tenantContext.companyId,
      userId: req.auth.userId,
      action: `${status} overtime request`,
      entity: 'overtime_request',
      entityId: id,
    });

    res.json({ request: row });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update overtime request' });
  }
}

/**
 * Weekly or monthly worked-hours summary, from real attendance data —
 * distinct from overtime requests (which are a separate approval flow for
 * hours beyond the normal schedule).
 */
async function getHoursSummary(req, res) {
  const { period } = req.query; // 'weekly' | 'monthly'
  if (!req.auth.employeeId) return res.status(400).json({ error: 'No employee record linked to this account' });

  const groupExpr = period === 'weekly'
    ? `date_trunc('week', check_in)`
    : `date_trunc('month', check_in)`;

  try {
    const result = await queryAsTenant(
      req.tenantContext,
      `select to_char(${groupExpr}, 'YYYY-MM-DD') as period_start,
              round(sum(extract(epoch from (coalesce(check_out, now()) - check_in))) / 3600.0, 2) as total_hours
       from attendance
       where employee_id = $1
         and check_in >= now() - interval '6 months'
       group by ${groupExpr}
       order by ${groupExpr} desc
       limit 12`,
      [req.auth.employeeId]
    );
    res.json({ period: period || 'monthly', summary: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch hours summary' });
  }
}

module.exports = { listOvertimeRequests, createOvertimeRequest, updateOvertimeStatus, getHoursSummary };
