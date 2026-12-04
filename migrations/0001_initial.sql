CREATE TABLE messages (
  id INTEGER PRIMARY KEY,
  recipient TEXT NOT NULL,
  sender TEXT NOT NULL,
  subject TEXT NOT NULL,
  code TEXT,
  received_at INTEGER NOT NULL
);

CREATE INDEX messages_recipient_received_at ON messages (recipient, received_at);
CREATE INDEX messages_received_at ON messages (received_at);
