CREATE TABLE "labby_session" (
	"id" serial PRIMARY KEY NOT NULL,
	"issue_id" integer,
	"owner_user_id" text NOT NULL,
	"agent_id" integer,
	"thread_id" text,
	"machine" text DEFAULT '' NOT NULL,
	"uri" text NOT NULL,
	"provider" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"state" text,
	"error" text,
	"folder" text,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"note" text,
	"mcp_server" text,
	"last_run_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "labby_session_uq" UNIQUE("issue_id","owner_user_id","machine","uri")
);
--> statement-breakpoint
ALTER TABLE "ai_agent" ADD COLUMN "labby" jsonb;--> statement-breakpoint
ALTER TABLE "labby_connection" ADD COLUMN "renewing_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "labby_session" ADD CONSTRAINT "labby_session_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "labby_session" ADD CONSTRAINT "labby_session_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "labby_session" ADD CONSTRAINT "labby_session_agent_id_ai_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."ai_agent"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "labby_session_thread_idx" ON "labby_session" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "labby_session_owner_idx" ON "labby_session" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "labby_session_agent_idx" ON "labby_session" USING btree ("agent_id");--> statement-breakpoint
CREATE TRIGGER labby_session_rev AFTER INSERT OR UPDATE OR DELETE ON labby_session
  FOR EACH ROW EXECUTE FUNCTION rev_issue_child('issue_id', 'detail');
--> statement-breakpoint
-- The owner's marker: what lists their sessions of all issues watches it.
CREATE FUNCTION rev_labby_session_owner() RETURNS trigger AS $$
DECLARE r labby_session%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  PERFORM bump_rev('labby-sessions:' || r.owner_user_id, NULL);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER labby_session_owner_rev AFTER INSERT OR UPDATE OR DELETE ON labby_session
  FOR EACH ROW EXECUTE FUNCTION rev_labby_session_owner();
