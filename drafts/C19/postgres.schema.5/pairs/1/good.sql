-- payment_events.test.ts tries an UPDATE and a DELETE as every role.
CREATE TABLE payment_events (id bigint PRIMARY KEY, body jsonb NOT NULL);
CREATE TRIGGER payment_events_fixed BEFORE UPDATE OR DELETE ON payment_events
  FOR EACH ROW EXECUTE FUNCTION refuse_change();
