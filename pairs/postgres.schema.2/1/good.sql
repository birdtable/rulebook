CREATE TABLE orders (id uuid PRIMARY KEY, updated_at timestamptz NOT NULL, created_by text NOT NULL);
CREATE TRIGGER orders_updated_at BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
GRANT SELECT, INSERT, UPDATE ON orders TO orders_app;
