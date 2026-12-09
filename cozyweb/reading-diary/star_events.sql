CREATE TABLE cozyweb_star_events (
    entry_id bigint PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
    starred_at timestamptz NOT NULL
);

CREATE FUNCTION cozyweb_record_star() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.starred IS NOT DISTINCT FROM OLD.starred THEN
            RETURN NEW;
        END IF;
    END IF;
    IF NEW.starred THEN
        INSERT INTO cozyweb_star_events VALUES (NEW.id, clock_timestamp())
        ON CONFLICT (entry_id) DO UPDATE SET starred_at = EXCLUDED.starred_at;
    ELSE
        DELETE FROM cozyweb_star_events WHERE entry_id = NEW.id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER cozyweb_track_star
AFTER INSERT OR UPDATE OF starred ON entries
FOR EACH ROW EXECUTE FUNCTION cozyweb_record_star();
