export const db = new PostgreSqlContainer("postgres:17.2");
export const cache = new GenericContainer("redis:7");
export const bare = new PostgreSqlContainer();
