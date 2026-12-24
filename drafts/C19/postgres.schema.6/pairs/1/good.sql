-- From the queue library's own migrations, pinned at 4.2.0.
CREATE SCHEMA queue;
CREATE TABLE queue.jobs (id bigint PRIMARY KEY);
