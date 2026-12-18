CREATE TABLE IF NOT EXISTS users (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    uid           VARCHAR(60)  NOT NULL UNIQUE,
    name          VARCHAR(100) NOT NULL,
    pass_hash     VARCHAR(100) NOT NULL,
    goal          DECIMAL(12,2) NOT NULL DEFAULT 30000,
    saved         DECIMAL(12,2) NOT NULL DEFAULT 0,
    budget_limit  DECIMAL(12,2) NOT NULL DEFAULT 0,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
    token       VARCHAR(64) PRIMARY KEY,
    user_id     BIGINT NOT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS family_members (
    id        BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id   BIGINT NOT NULL,
    name      VARCHAR(100) NOT NULL,
    relation  VARCHAR(60)  NOT NULL DEFAULT '',
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transactions (
    id       BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id  BIGINT NOT NULL,
    type     VARCHAR(10)  NOT NULL CHECK (type IN ('income','expense')),
    category VARCHAR(30)  NOT NULL,
    amount   DECIMAL(12,2) NOT NULL CHECK (amount > 0),
    note     VARCHAR(255) NOT NULL DEFAULT '',
    who      VARCHAR(100) NOT NULL DEFAULT '',
    tx_date  DATE NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, tx_date);
