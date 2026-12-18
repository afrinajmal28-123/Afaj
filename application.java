
package com.nestora;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.security.SecureRandom;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.*;

@SpringBootApplication
public class Application {

    public static void main(String[] args) {
        SpringApplication.run(Application.class, args);
    }

    // ---------- helpers ----------

    static ResponseStatusException bad(String msg) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, msg);
    }

    static String str(Map<String, Object> m, String k) {
        Object v = m.get(k);
        return v == null ? "" : v.toString().trim();
    }

    static double num(Map<String, Object> m, String k) {
        try {
            return Double.parseDouble(str(m, k));
        } catch (NumberFormatException e) {
            throw bad("Invalid number for '" + k + "'");
        }
    }

    // ---------- CORS ----------

    @Component
    static class Cors implements WebMvcConfigurer {
        @Value("${nestora.cors-origin:*}") String origin;

        @Override
        public void addCorsMappings(CorsRegistry r) {
            r.addMapping("/api/**")
                    .allowedOriginPatterns(origin)
                    .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                    .allowedHeaders("*");
        }
    }

    // ---------- auth service ----------

    @Component
    static class Auth {
        private final JdbcTemplate jdbc;
        private final BCryptPasswordEncoder enc = new BCryptPasswordEncoder();
        private final SecureRandom rnd = new SecureRandom();
        @Value("${nestora.session-days:30}") int days;

        Auth(JdbcTemplate jdbc) { this.jdbc = jdbc; }

        String newSession(long userId) {
            byte[] b = new byte[32];
            rnd.nextBytes(b);
            StringBuilder sb = new StringBuilder();
            for (byte x : b) sb.append(String.format("%02x", x));
            jdbc.update("INSERT INTO sessions(token, user_id) VALUES (?, ?)", sb.toString(), userId);
            return sb.toString();
        }

        String token(String header) {
            if (header == null || !header.startsWith("Bearer "))
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please log in");
            return header.substring(7).trim();
        }

        /** Returns the user id for a valid, unexpired session or throws 401. */
        long user(String header) {
            List<Long> ids = jdbc.queryForList(
                    "SELECT user_id FROM sessions WHERE token = ? AND created_at > DATEADD('DAY', ?, CURRENT_TIMESTAMP)",
                    Long.class, token(header), -days);
            if (ids.isEmpty()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Session expired");
            return ids.get(0);
        }

        String hash(String pass) { return enc.encode(pass); }
        boolean matches(String pass, String hash) { return enc.matches(pass, hash); }
    }

    // ---------- auth endpoints ----------

    @RestController
    @RequestMapping("/api/auth")
    static class AuthController {
        private final JdbcTemplate jdbc;
        private final Auth auth;

        AuthController(JdbcTemplate jdbc, Auth auth) { this.jdbc = jdbc; this.auth = auth; }

        @PostMapping("/register")
        Map<String, Object> register(@RequestBody Map<String, Object> b) {
            String uid = str(b, "uid").toLowerCase(), pass = str(b, "pass"), name = str(b, "name");
            if (uid.isEmpty()) throw bad("Enter a user ID");
            if (pass.length() < 6) throw bad("Use at least 6 characters for the password");
            if (name.isEmpty()) throw bad("Enter your name");
            if (jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE uid = ?", Integer.class, uid) > 0)
                throw new ResponseStatusException(HttpStatus.CONFLICT, "That ID is already registered");
            jdbc.update("INSERT INTO users(uid, name, pass_hash) VALUES (?, ?, ?)", uid, name, auth.hash(pass));
            long id = jdbc.queryForObject("SELECT id FROM users WHERE uid = ?", Long.class, uid);
            return Map.of("token", auth.newSession(id), "user", name);
        }

        @PostMapping("/login")
        Map<String, Object> login(@RequestBody Map<String, Object> b) {
            List<Map<String, Object>> r = jdbc.queryForList(
                    "SELECT id, name, pass_hash FROM users WHERE uid = ?", str(b, "uid").toLowerCase());
            if (r.isEmpty() || !auth.matches(str(b, "pass"), (String) r.get(0).get("pass_hash")))
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Wrong ID or password");
            long id = ((Number) r.get(0).get("id")).longValue();
            return Map.of("token", auth.newSession(id), "user", r.get(0).get("name"));
        }

        @PostMapping("/logout")
        Map<String, Object> logout(@RequestHeader(value = "Authorization", required = false) String h) {
            jdbc.update("DELETE FROM sessions WHERE token = ?", auth.token(h));
            return Map.of("ok", true);
        }
    }

    // ---------- data endpoints ----------

    @RestController
    @RequestMapping("/api")
    static class DataController {
        private final JdbcTemplate jdbc;
        private final Auth auth;
        private static final Set<String> INCOME = Set.of("Salary", "Business", "Other");
        private static final Set<String> EXPENSE =
                Set.of("Food", "Shopping", "Bills", "Travel", "Health", "Education", "Others");

        DataController(JdbcTemplate jdbc, Auth auth) { this.jdbc = jdbc; this.auth = auth; }

        /** Whole account in the same shape the front end keeps in localStorage. */
        @GetMapping("/data")
        Map<String, Object> data(@RequestHeader(value = "Authorization", required = false) String h) {
            long uid = auth.user(h);
            Map<String, Object> u = jdbc.queryForMap(
                    "SELECT name, goal, saved, budget_limit FROM users WHERE id = ?", uid);
            List<Map<String, Object>> tx = jdbc.query(
                    "SELECT id, type, category, amount, note, who, tx_date FROM transactions WHERE user_id = ? ORDER BY tx_date DESC, id DESC",
                    (rs, i) -> {
                        Map<String, Object> m = new LinkedHashMap<>();
                        m.put("id", rs.getLong("id"));
                        m.put("type", rs.getString("type"));
                        m.put("cat", rs.getString("category"));
                        m.put("amt", rs.getDouble("amount"));
                        m.put("note", rs.getString("note"));
                        m.put("who", rs.getString("who"));
                        m.put("date", rs.getDate("tx_date").toLocalDate().toString());
                        return m;
                    }, uid);
            List<Map<String, Object>> fam = jdbc.query(
                    "SELECT id, name, relation FROM family_members WHERE user_id = ? ORDER BY id",
                    (rs, i) -> {
                        Map<String, Object> m = new LinkedHashMap<>();
                        m.put("id", rs.getLong("id"));
                        m.put("name", rs.getString("name"));
                        m.put("rel", rs.getString("relation"));
                        return m;
                    }, uid);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("user", u.get("NAME"));
            out.put("tx", tx);
            out.put("family", fam);
            out.put("goal", ((Number) u.get("GOAL")).doubleValue());
            out.put("saved", ((Number) u.get("SAVED")).doubleValue());
            out.put("limit", ((Number) u.get("BUDGET_LIMIT")).doubleValue());
            return out;
        }

        @PostMapping("/tx")
        Map<String, Object> addTx(@RequestHeader(value = "Authorization", required = false) String h,
                                  @RequestBody Map<String, Object> b) {
            long uid = auth.user(h);
            Object[] v = checkTx(b);
            long id = insert("INSERT INTO transactions(user_id, type, category, amount, note, who, tx_date) VALUES (?,?,?,?,?,?,?)",
                    uid, v[0], v[1], v[2], str(b, "note"), str(b, "who"), v[3]);
            return Map.of("id", id);
        }

        /** Validates a transaction body; returns {type, category, amount, sql date}. */
        private Object[] checkTx(Map<String, Object> b) {
            String type = str(b, "type"), cat = str(b, "cat");
            double amt = num(b, "amt");
            if (!type.equals("income") && !type.equals("expense")) throw bad("Type must be income or expense");
            if (!(type.equals("income") ? INCOME : EXPENSE).contains(cat)) throw bad("Unknown category");
            if (amt <= 0) throw bad("Amount must be greater than 0");
            LocalDate date;
            try {
                date = LocalDate.parse(str(b, "date"));
            } catch (Exception e) {
                throw bad("Date must be YYYY-MM-DD");
            }
            return new Object[]{type, cat, amt, java.sql.Date.valueOf(date)};
        }

        @PutMapping("/tx/{id}")
        Map<String, Object> updateTx(@RequestHeader(value = "Authorization", required = false) String h,
                                     @PathVariable long id, @RequestBody Map<String, Object> b) {
            long uid = auth.user(h);
            Object[] v = checkTx(b);
            int n = jdbc.update("UPDATE transactions SET type = ?, category = ?, amount = ?, note = ?, who = ?, tx_date = ? WHERE id = ? AND user_id = ?",
                    v[0], v[1], v[2], str(b, "note"), str(b, "who"), v[3], id, uid);
            if (n == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Transaction not found");
            return Map.of("ok", true);
        }

        @DeleteMapping("/tx/{id}")
        Map<String, Object> delTx(@RequestHeader(value = "Authorization", required = false) String h, @PathVariable long id) {
            int n = jdbc.update("DELETE FROM transactions WHERE id = ? AND user_id = ?", id, auth.user(h));
            if (n == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Transaction not found");
            return Map.of("ok", true);
        }

        @PostMapping("/family")
        Map<String, Object> addMember(@RequestHeader(value = "Authorization", required = false) String h,
                                      @RequestBody Map<String, Object> b) {
            long uid = auth.user(h);
            if (str(b, "name").isEmpty()) throw bad("Enter a name");
            long id = insert("INSERT INTO family_members(user_id, name, relation) VALUES (?,?,?)",
                    uid, str(b, "name"), str(b, "rel"));
            return Map.of("id", id);
        }

        @PutMapping("/family/{id}")
        Map<String, Object> updateMember(@RequestHeader(value = "Authorization", required = false) String h,
                                         @PathVariable long id, @RequestBody Map<String, Object> b) {
            long uid = auth.user(h);
            String name = str(b, "name");
            if (name.isEmpty()) throw bad("Enter a name");
            List<String> old = jdbc.queryForList("SELECT name FROM family_members WHERE id = ? AND user_id = ?", String.class, id, uid);
            if (old.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Member not found");
            jdbc.update("UPDATE family_members SET name = ?, relation = ? WHERE id = ? AND user_id = ?", name, str(b, "rel"), id, uid);
            jdbc.update("UPDATE transactions SET who = ? WHERE user_id = ? AND who = ?", name, uid, old.get(0));
            return Map.of("ok", true);
        }

        @DeleteMapping("/family/{id}")
        Map<String, Object> delMember(@RequestHeader(value = "Authorization", required = false) String h, @PathVariable long id) {
            int n = jdbc.update("DELETE FROM family_members WHERE id = ? AND user_id = ?", id, auth.user(h));
            if (n == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Member not found");
            return Map.of("ok", true);
        }

        /** Update any of: goal, saved, limit. */
        @PutMapping("/settings")
        Map<String, Object> settings(@RequestHeader(value = "Authorization", required = false) String h,
                                     @RequestBody Map<String, Object> b) {
            long uid = auth.user(h);
            if (b.containsKey("goal")) {
                if (num(b, "goal") <= 0) throw bad("Goal must be greater than 0");
                jdbc.update("UPDATE users SET goal = ? WHERE id = ?", num(b, "goal"), uid);
            }
            if (b.containsKey("saved")) {
                jdbc.update("UPDATE users SET saved = ? WHERE id = ?", Math.max(0, num(b, "saved")), uid);
            }
            if (b.containsKey("limit")) {
                jdbc.update("UPDATE users SET budget_limit = ? WHERE id = ?", Math.max(0, num(b, "limit")), uid);
            }
            return Map.of("ok", true);
        }

        /** Add (+) or withdraw (-) money from the emergency fund. */
        @PostMapping("/fund")
        Map<String, Object> fund(@RequestHeader(value = "Authorization", required = false) String h,
                                 @RequestBody Map<String, Object> b) {
            long uid = auth.user(h);
            double amt = num(b, "amt"), op = num(b, "op") >= 0 ? 1 : -1;
            if (amt <= 0) throw bad("Amount must be greater than 0");
            jdbc.update("UPDATE users SET saved = GREATEST(0, saved + ?) WHERE id = ?", amt * op, uid);
            return Map.of("saved", jdbc.queryForObject("SELECT saved FROM users WHERE id = ?", Double.class, uid));
        }

        /** Delete all transactions, family members and reset fund (keeps the login). */
        @DeleteMapping("/data")
        Map<String, Object> clear(@RequestHeader(value = "Authorization", required = false) String h) {
            long uid = auth.user(h);
            jdbc.update("DELETE FROM transactions WHERE user_id = ?", uid);
            jdbc.update("DELETE FROM family_members WHERE user_id = ?", uid);
            jdbc.update("UPDATE users SET goal = 30000, saved = 0, budget_limit = 0 WHERE id = ?", uid);
            return Map.of("ok", true);
        }

        private long insert(String sql, Object... args) {
            KeyHolder kh = new GeneratedKeyHolder();
            jdbc.update(con -> {
                var ps = con.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
                for (int i = 0; i < args.length; i++) ps.setObject(i + 1, args[i]);
                return ps;
            }, kh);
            return Objects.requireNonNull(kh.getKey()).longValue();
        }
    }
}