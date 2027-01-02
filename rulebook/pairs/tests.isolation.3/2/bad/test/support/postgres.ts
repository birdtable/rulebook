import { PostgreSqlContainer } from "@testcontainers/postgresql";
export const start = () => new PostgreSqlContainer("postgres:17").start();
