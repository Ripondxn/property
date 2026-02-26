# Copyright (c) 2026, Ripon Ahmed and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document


class ListofProperty(Document):
	pass


@frappe.whitelist()
def get_related(doctype, property_name, start=0, page_length=10, search=None):
	"""Return related records for a given doctype linked to property_name.
	Tries common link fields and returns rows + total count.
	"""

	# If the DocType itself doesn't exist in this site, return empty result
	if not frappe.db.exists('DocType', doctype):
		return {'rows': [], 'total': 0, 'error': 'doctype_missing'}

	filters = None
	link_fields = ['property', 'parent_property', 'property_name', 'parent']
	# Find a link field that has any records
	for field in link_fields:
		try:
			cnt = frappe.db.count(doctype, filters=[[field, '=', property_name]])
		except Exception as e:
			# probably table/column doesn't exist for this doctype; skip this field
			frappe.log_error(title='get_related db count error', message=f'{doctype}.{field}: {e}')
			continue
		if cnt:
			filters = [[field, '=', property_name]]
			total = cnt
			break

	if not filters:
		# no records found for common link fields
		return {'rows': [], 'total': 0}

	# apply search if provided
	if search:
		# simple name/title like search
		filters.append(['name', 'like', f"%{search}%"])

	start = int(start) if start else 0
	page_length = int(page_length) if page_length else 10

	rows = frappe.get_all(doctype, filters=filters, fields=['name', 'title', 'status', 'owner', 'modified'], limit_start=start, limit_page_length=page_length, order_by='modified desc')

	return {'rows': rows, 'total': total}


@frappe.whitelist()
def find_property_link_fields():
	"""Diagnostic: return DocTypes that have Link fields pointing to Property
	or fields named 'property'. Safe read-only helper for debugging.
	"""
	# find Link fields whose options points to Property or 'List of Property'
	link_fields = frappe.get_all('DocField', filters=[['fieldtype', '=', 'Link'], ['options', 'in', ['Property', 'List of Property']]], fields=['parent', 'fieldname', 'options'])
	# find fields explicitly named 'property'
	prop_named = frappe.get_all('DocField', filters=[['fieldname', '=', 'property']], fields=['parent', 'fieldname', 'options'])
	return {'link_options': link_fields, 'fieldname_property': prop_named}


@frappe.whitelist()
def create_demo_doctypes(property_name):
	"""Create simple demo DocTypes (Unit, Room, Partition) with a Link to
	'List of Property' and insert a couple of sample records linked to
	the provided property_name. Safe: only creates missing doctypes.
	Returns a summary dict.
	"""
	created = []
	inserted = []
	for dt_name in ('Unit', 'Room', 'Partition'):
		# create DocType if missing
		if not frappe.db.exists('DocType', dt_name):
			dt = frappe.new_doc('DocType')
			dt.name = dt_name
			dt.module = 'Property'
			dt.custom = 1
			dt.autoname = 'field:title'
			dt.istable = 0
			dt.fields = [
				{
					'fieldname': 'property',
					'label': 'Property',
					'fieldtype': 'Link',
					'options': 'List of Property'
				},
				{
					'fieldname': 'title',
					'label': 'Title',
					'fieldtype': 'Data'
				}
			]
			# minimal permissions so System Manager can use them
			dt.permissions = [
				{'role': 'System Manager', 'read': 1, 'write': 1, 'create': 1}
			]
			try:
				dt.insert(ignore_permissions=True)
				frappe.db.commit()
				created.append(dt_name)
			except Exception as e:
				frappe.log_error(title='create_demo_doctypes error', message=f'{dt_name}: {e}')
		# insert a couple of sample records if DocType exists
		if frappe.db.exists('DocType', dt_name):
			for i in range(1, 3):
				rec = {
					'doctype': dt_name,
					'property': property_name,
					'title': f'Demo {dt_name} {i} for {property_name}'
				}
				try:
					d = frappe.get_doc(rec).insert(ignore_permissions=True)
					frappe.db.commit()
					inserted.append(f"{dt_name}:{d.name}")
				except Exception as e:
					# if insert fails (e.g., duplicate), log and continue
					frappe.log_error(title='create_demo_records error', message=f'{dt_name}: {e}')

	return {'created': created, 'inserted': inserted}


@frappe.whitelist()
def create_demo_named_doctypes(prefix, property_name):
	"""Create demo doctypes named <prefix>Unit/<prefix>Room/<prefix>Partition and insert sample records.
	Returns summary.
	"""
	created = []
	inserted = []
	for base in ('Unit', 'Room', 'Partition'):
		dt_name = f"{prefix}{base}"
		# create DocType if missing
		if not frappe.db.exists('DocType', dt_name):
			dt = frappe.new_doc('DocType')
			dt.name = dt_name
			dt.module = 'Property'
			dt.custom = 1
			dt.autoname = 'field:title'
			dt.istable = 0
			dt.fields = [
				{'fieldname': 'property', 'label': 'Property', 'fieldtype': 'Link', 'options': 'List of Property'},
				{'fieldname': 'title', 'label': 'Title', 'fieldtype': 'Data'},
			]
			dt.permissions = [{'role': 'System Manager', 'read': 1, 'write': 1, 'create': 1}]
			try:
				dt.insert(ignore_permissions=True)
				frappe.db.commit()
				created.append(dt_name)
			except Exception as e:
				frappe.log_error(title='create_demo_named_doctypes error', message=f'{dt_name}: {e}')

		# insert sample records
		if frappe.db.exists('DocType', dt_name):
			for i in range(1, 3):
				rec = {'doctype': dt_name, 'property': property_name, 'title': f'Demo {dt_name} {i} for {property_name}'}
				try:
					d = frappe.get_doc(rec).insert(ignore_permissions=True)
					frappe.db.commit()
					inserted.append(f"{dt_name}:{d.name}")
				except Exception as e:
					frappe.log_error(title='create_demo_named_records error', message=f'{dt_name}: {e}')

	return {'created': created, 'inserted': inserted}


@frappe.whitelist()
def check_doctypes_status(names):
	"""Return per-name whether DocType exists and whether its DB table exists.
	Names: list of DocType names.
	"""
	out = {}
	for name in names:
		exists = bool(frappe.db.exists('DocType', name))
		table_exists = False
		if exists:
			try:
				frappe.db.sql(f"select count(*) from `tab{name}` limit 1")
				table_exists = True
			except Exception:
				table_exists = False
		out[name] = {'doctype_exists': exists, 'table_exists': table_exists}
	return out


@frappe.whitelist()
def force_create_demo_tables_and_doctypes(property_name):
	"""Force-create SQL tables for Unit/Room/Partition, attempt to create DocType
	records, and insert demo rows linked to property_name. Returns summary and
	any errors encountered. This is destructive and should be used only for demo.
	"""
	from frappe.utils import now
	summary = {'tables_created': [], 'doctypes_created': [], 'rows_inserted': [], 'errors': []}
	for name in ('Unit', 'Room', 'Partition'):
		# 1) create SQL table if missing
		create_sql = f"""
		CREATE TABLE IF NOT EXISTS `tab{name}` (
		  `name` varchar(140) NOT NULL,
		  `property` varchar(140),
		  `title` varchar(255),
		  `owner` varchar(255),
		  `creation` DATETIME,
		  `modified` DATETIME,
		  PRIMARY KEY (`name`)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
		"""
		try:
			frappe.db.sql(create_sql)
			summary['tables_created'].append(name)
		except Exception as e:
			summary['errors'].append(f"create_table_{name}: {e}")

		# 2) try to create DocType via framework (may fail, but we try)
		if not frappe.db.exists('DocType', name):
			try:
				dt = frappe.new_doc('DocType')
				dt.name = name
				dt.module = 'Property'
				dt.custom = 1
				dt.autoname = 'field:title'
				dt.istable = 0
				dt.fields = [
					{'fieldname': 'property', 'label': 'Property', 'fieldtype': 'Link', 'options': 'List of Property'},
					{'fieldname': 'title', 'label': 'Title', 'fieldtype': 'Data'},
				]
				dt.permissions = [{'role': 'System Manager', 'read': 1, 'write': 1, 'create': 1}]
				dt.insert(ignore_permissions=True)
				frappe.db.commit()
				summary['doctypes_created'].append(name)
			except Exception as e:
				summary['errors'].append(f"create_doctype_{name}: {e}")

		# 3) insert sample rows directly into table
		try:
			now_ts = now()
			for i in (1, 2):
				rec_name = f"{name}-{property_name}-{i}"
				frappe.db.sql(
					f"INSERT INTO `tab{name}` (`name`,`property`,`title`,`owner`,`creation`,`modified`) VALUES (%s,%s,%s,%s,%s,%s)",
					(rec_name, property_name, f"Demo {name} {i} for {property_name}", 'Administrator', now_ts, now_ts)
				)
				summary['rows_inserted'].append(f"{name}:{rec_name}")
			frappe.db.commit()
		except Exception as e:
			summary['errors'].append(f"insert_rows_{name}: {e}")

	return summary


@frappe.whitelist()
def create_doctypes_via_framework():
	"""Attempt to create Unit/Room/Partition DocType records via framework
	API by creating a DocType doc and adding DocField children. Return a
	summary with success/error messages. This is safer than raw SQL but may
	still fail depending on permissions and environment.
	"""
	results = {'created': [], 'errors': []}
	for name in ('Unit', 'Room', 'Partition'):
		if frappe.db.exists('DocType', name):
			results['errors'].append(f"{name}: already exists")
			continue
		try:
			# create DocType document
			dt = frappe.get_doc({
				'doctype': 'DocType',
				'name': name,
				'module': 'Property',
				'custom': 1,
				'autoname': 'field:title',
				'istable': 0,
				'fields': [],
				'permissions': []
			})
			dt.insert(ignore_permissions=True)
			# add DocField children
			for f in [
				{'fieldname': 'property', 'label': 'Property', 'fieldtype': 'Link', 'options': 'List of Property'},
				{'fieldname': 'title', 'label': 'Title', 'fieldtype': 'Data'}
			]:
				df = frappe.get_doc({
					'doctype': 'DocField',
					'parent': name,
					'parenttype': 'DocType',
					'parentfield': 'fields',
					'fieldname': f['fieldname'],
					'label': f['label'],
					'fieldtype': f['fieldtype'],
					'options': f.get('options')
				})
				df.insert(ignore_permissions=True)
			frappe.db.commit()
			results['created'].append(name)
		except Exception as e:
			# capture full traceback message
			import traceback
			results['errors'].append(f"{name}: {e}\n" + traceback.format_exc())

	return results


@frappe.whitelist()
def check_workspace_status():
	"""Diagnostic: check whether Workspace DocType exists, issingle,
	how many records exist, current user's roles, and whether create
	permission is available.
	"""
	out = {}
	out['doctype_exists'] = bool(frappe.db.exists('DocType', 'Workspace'))
	if not out['doctype_exists']:
		return out
	dt = frappe.get_doc('DocType', 'Workspace')
	out['issingle'] = getattr(dt, 'issingle', False)
	out['module'] = getattr(dt, 'module', None)
	# count workspace records (if not single)
	if not out['issingle']:
		try:
			out['workspace_count'] = frappe.db.count('Workspace')
		except Exception as e:
			out['workspace_count_error'] = str(e)
	# roles and docperms
	out['user_roles'] = frappe.get_roles()
	try:
		out['docperms'] = frappe.get_all('DocPerm', filters=[['parent', '=', 'Workspace']], fields=['role', 'create', 'read', 'write', 'submit'])
		# whether any of the user's roles allow create
		user_roles = set(out['user_roles'])
		out['can_create'] = any(d.get('create') for d in out['docperms'] if d.get('role') in user_roles)
	except Exception as e:
		out['docperms_error'] = str(e)
	return out
