import sqlite3, pathlib, unittest, json
ROOT=pathlib.Path(__file__).resolve().parents[1]
class Invariants(unittest.TestCase):
 def setUp(self):
  self.db=sqlite3.connect(':memory:');self.db.execute('PRAGMA foreign_keys=ON')
  for f in sorted((ROOT/'drizzle').glob('*.sql')):self.db.executescript(f.read_text())
  self.db.execute("INSERT INTO suppliers(id,workspace,name,created_at) VALUES('s','live','Test supplier','2026-11-28')")
  self.db.execute("INSERT INTO machines(id,workspace,code,name,type,brand,model,year,status,created_at) VALUES('m','live','TEST','Test machine','Excavadora','Test','Test',2026,'available','2026-11-28')")
 def expense(self,reason='Comprobante pendiente justificado'):
  self.db.execute("INSERT INTO expenses(id,workspace,supplier_id,date,description,status,exception_reason,created_at,created_by) VALUES('e','live','s','2026-11-28','Test','draft',?,'2026-11-28','Test')",(reason,))
  self.db.execute("INSERT INTO expense_lines(id,expense_id,machine_id,category,amount_cents) VALUES('l','e','m','Repuestos',120000000)")
 def approve(self):self.db.execute("UPDATE expenses SET status='approved' WHERE id='e'")
 def test_requires_proof_or_exception(self):
  self.expense('')
  with self.assertRaisesRegex(sqlite3.IntegrityError,'proof_required'):self.approve()
  self.assertEqual(self.db.execute("SELECT status FROM expenses WHERE id='e'").fetchone()[0],'draft')
 def test_partial_payments_and_overpayment(self):
  self.expense();self.approve()
  self.db.execute("INSERT INTO payments(id,expense_id,date,amount_cents,method,created_at) VALUES('p1','e','2026-11-28',50000000,'Transferencia','2026-11-28')")
  with self.assertRaisesRegex(sqlite3.IntegrityError,'payment_exceeds'):
   self.db.execute("INSERT INTO payments(id,expense_id,date,amount_cents,method,created_at) VALUES('p2','e','2026-11-28',70000001,'Transferencia','2026-11-28')")
  self.assertEqual(self.db.execute('SELECT SUM(amount_cents) FROM payments').fetchone()[0],50000000)
  self.db.execute("INSERT INTO payments(id,expense_id,date,amount_cents,method,created_at) VALUES('p3','e','2026-11-28',70000000,'Transferencia','2026-11-28')")
  self.assertEqual(self.db.execute('SELECT SUM(amount_cents) FROM expense_lines').fetchone()[0],120000000)
 def test_unapproved_payment_rejected(self):
  self.expense()
  with self.assertRaisesRegex(sqlite3.IntegrityError,'payment_exceeds'):self.db.execute("INSERT INTO payments(id,expense_id,date,amount_cents,method,created_at) VALUES('p','e','2026-11-28',1,'Transferencia','2026-11-28')")
 def test_approved_lines_immutable(self):
  self.expense();self.approve()
  with self.assertRaisesRegex(sqlite3.IntegrityError,'approved_immutable'):self.db.execute("DELETE FROM expense_lines WHERE expense_id='e'")
  with self.assertRaisesRegex(sqlite3.IntegrityError,'approved_immutable'):self.db.execute("UPDATE expense_lines SET amount_cents=1 WHERE expense_id='e'")
 def test_approved_cannot_be_returned(self):
  self.expense();self.approve()
  with self.assertRaisesRegex(sqlite3.IntegrityError,'invalid_transition'):self.db.execute("UPDATE expenses SET status='returned' WHERE id='e'")
 def test_completion_creates_exactly_one_cycle(self):
  self.db.execute("INSERT INTO plans(id,workspace,machine_id,title,interval_days,interval_hours) VALUES('plan','live','m','Service',30,250)")
  self.db.execute("INSERT INTO maintenance(id,workspace,machine_id,plan_id,title,type,priority,status,due_date,due_hours,checklist,created_at) VALUES('o','live','m','plan','Service','preventive','normal','scheduled','2026-11-20',1000,?,'2026-11-01')",(json.dumps([{'id':'t','title':'Verify','done':True}]),))
  self.db.execute("UPDATE maintenance SET status='completed',completed_at='2026-11-28T15:00:00Z',completed_hours=1200,completed_km=0 WHERE id='o'")
  cycle=self.db.execute("SELECT due_date,due_hours,checklist FROM maintenance WHERE id<>'o'").fetchone()
  self.assertEqual(cycle[0],'2026-12-28');self.assertEqual(cycle[1],1450);self.assertFalse(json.loads(cycle[2])[0]['done'])
  self.assertEqual(self.db.execute("SELECT due_date,due_hours FROM maintenance WHERE id='o'").fetchone(),('2026-11-20',1000))
  self.db.execute("UPDATE maintenance SET status='completed' WHERE id='o'")
  self.assertEqual(self.db.execute('SELECT COUNT(*) FROM maintenance').fetchone()[0],2)
 def member(self,ident='u',company='legacy',email='operator@example.com'):
  self.db.execute("INSERT INTO members(id,email,name,role,company_id) VALUES(?,?,'Same name','operator',?)",(ident,email,company))
 def usage(self,ident='usage',start='2026-11-28T12:00:00.000Z',end='2026-11-28T21:00:00.000Z',status='accepted'):
  self.db.execute("""INSERT INTO usage_logs(id,workspace,machine_id,member_id,kind,mode,date,started_at,ended_at,hours,
   client_created_at,received_at,status,payload) VALUES(?,'live','m','u','usage','manual','2026-11-28',?,?,8,'2026-11-28T21:00:00Z','2026-11-28T21:00:00Z',?,'{}')""",(ident,start,end,status))
 def test_company_email_is_not_global(self):
  self.member()
  self.db.execute("INSERT INTO companies VALUES('b','Company B','test','2026-11-28')")
  self.member('other','b')
  self.assertEqual(self.db.execute("SELECT count(*) FROM members WHERE email='operator@example.com'").fetchone()[0],2)
 def test_assignment_cannot_cross_company(self):
  self.db.execute("INSERT INTO companies VALUES('b','Company B','test','2026-11-28')")
  self.member('other','b')
  with self.assertRaisesRegex(sqlite3.IntegrityError,'assignment_company'):
   self.db.execute("INSERT INTO machine_assignments VALUES('a','m','other','2026-11-28',NULL)")
 def test_assignment_changes_invalidate_stale_machine_revision(self):
  self.member()
  original=self.db.execute("SELECT revision FROM machines WHERE id='m'").fetchone()[0]
  self.db.execute("INSERT INTO machine_assignments VALUES('a','m','u','2026-11-28',NULL)")
  self.assertGreater(self.db.execute("SELECT revision FROM machines WHERE id='m'").fetchone()[0],original)
  after=self.db.execute("SELECT revision FROM machines WHERE id='m'").fetchone()[0]
  self.db.execute("UPDATE machine_assignments SET revoked_at='2026-11-29' WHERE id='a'")
  self.assertGreater(self.db.execute("SELECT revision FROM machines WHERE id='m'").fetchone()[0],after)
 def test_accepted_usage_cannot_be_overwritten(self):
  self.member();self.usage()
  with self.assertRaisesRegex(sqlite3.IntegrityError,'usage_immutable'):
   self.db.execute("UPDATE usage_logs SET hours=1 WHERE id='usage'")
 def test_overlapping_accepted_usage_is_rejected(self):
  self.member();self.usage()
  with self.assertRaisesRegex(sqlite3.IntegrityError,'usage_overlap'):self.usage('overlap')
  self.usage('review',status='review')
  with self.assertRaisesRegex(sqlite3.IntegrityError,'usage_overlap'):
   self.db.execute("UPDATE usage_logs SET status='accepted' WHERE id='review'")
 def test_adjacent_shifts_are_allowed(self):
  self.member();self.usage(end='2026-11-28T16:00:00.000Z')
  self.usage('afternoon',start='2026-11-28T16:00:00.000Z')
  self.assertEqual(self.db.execute('SELECT count(*) FROM usage_logs').fetchone()[0],2)
 def test_stale_counter_assertion_aborts(self):
  revision=self.db.execute("SELECT revision FROM machines WHERE id='m'").fetchone()[0]
  self.db.execute("UPDATE machines SET hours=1020 WHERE id='m'")
  with self.assertRaises(sqlite3.IntegrityError):
   self.db.execute("INSERT INTO write_guards(id,valid) SELECT 'guard',revision=? FROM machines WHERE id='m'",(revision,))
  self.assertEqual(self.db.execute("SELECT hours FROM machines WHERE id='m'").fetchone()[0],1020)
 def photo_file(self,ident='photo',workspace='live',entity='m',kind='machine_photo',mime='image/png'):
  self.db.execute("INSERT INTO files(id,workspace,entity_type,entity_id,name,mime,size,object_key,created_at) VALUES(?,?,?,?,?,?,1,?,'2026-11-28')",(ident,workspace,kind,entity,'photo.png',mime,ident))
 def test_photo_reference_cannot_cross_workspace_or_machine(self):
  for ident,ws,entity in [('other-space','demo','m'),('other-machine','live','another')]:
   self.photo_file(ident,ws,entity)
   with self.assertRaisesRegex(sqlite3.IntegrityError,'invalid_machine_photo'):
    self.db.execute("INSERT INTO machine_photos(machine_id,file_id) VALUES('m',?)",(ident,))
 def test_documents_cannot_become_machine_photos(self):
  self.photo_file(kind='machine',mime='application/pdf')
  with self.assertRaisesRegex(sqlite3.IntegrityError,'invalid_machine_photo'):
   self.db.execute("INSERT INTO machine_photos VALUES('m','photo')")
 def test_photo_replacement_preserves_reference_integrity(self):
  self.photo_file();self.db.execute("INSERT INTO machine_photos VALUES('m','photo')")
  self.photo_file('invalid','demo')
  with self.assertRaisesRegex(sqlite3.IntegrityError,'invalid_machine_photo'):
   self.db.execute("UPDATE machine_photos SET file_id='invalid' WHERE machine_id='m'")
  self.assertEqual(self.db.execute("SELECT file_id FROM machine_photos WHERE machine_id='m'").fetchone()[0],'photo')
if __name__=='__main__':unittest.main(verbosity=2)
