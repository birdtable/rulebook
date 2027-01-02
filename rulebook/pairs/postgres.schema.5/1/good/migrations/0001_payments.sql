CREATE TABLE payments (id bigint PRIMARY KEY, amount bigint NOT NULL);
CREATE TRIGGER payments_keep BEFORE UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION refuse_change();
