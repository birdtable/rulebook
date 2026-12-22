export const db = new PostgreSqlContainer("postgres:17.2@sha256:0000000000000000000000000000000000000000000000000000000000000000");
export const cache = new GenericContainer(IMAGES.redis);
export const deps = new Container();
