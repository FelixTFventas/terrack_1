ALTER TABLE `machines` ADD `last_km_reading` text;--> statement-breakpoint
CREATE TRIGGER line_immutable_update BEFORE UPDATE ON expense_lines WHEN (SELECT status FROM expenses WHERE id=OLD.expense_id) NOT IN ('draft','returned') BEGIN SELECT RAISE(ABORT,'approved_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER expense_lifecycle_guard BEFORE UPDATE OF status ON expenses WHEN NEW.status <> OLD.status AND NOT ((OLD.status='draft' AND NEW.status IN ('pending','approved','void')) OR (OLD.status='pending' AND NEW.status IN ('approved','returned','void')) OR (OLD.status='returned' AND NEW.status IN ('draft','pending','void')) OR (OLD.status='approved' AND NEW.status='void')) BEGIN SELECT RAISE(ABORT,'invalid_transition'); END;
