CREATE DATABASE calendario;
USE calendario;

CREATE TABLE notes (
  id INT IDENTITY(1,1) PRIMARY KEY,
  date DATE UNIQUE,
  note TEXT
);
