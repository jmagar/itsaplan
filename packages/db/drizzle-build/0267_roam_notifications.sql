CREATE TABLE "labby_connection" (
	"user_id" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"secret_ciphertext" text NOT NULL,
	"secret_iv" text NOT NULL,
	"secret_auth_tag" text NOT NULL,
	"connected_at" timestamp with time zone,
	"last_error" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roam_message" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"issue_id" integer NOT NULL,
	"comment_id" integer,
	"chat_id" text NOT NULL,
	"timestamp" bigint NOT NULL,
	"read_until" bigint NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_roam_account" (
	"user_id" text PRIMARY KEY NOT NULL,
	"roam_id" text NOT NULL,
	"roam_user_id" text NOT NULL,
	"name" text,
	"roam_name" text,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_roam_account_roam_user_unique" UNIQUE("roam_id","roam_user_id")
);
--> statement-breakpoint
CREATE TABLE "workspace_roam_setting" (
	"workspace_id" integer PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"bot_url" text,
	"secret_ciphertext" text,
	"secret_iv" text,
	"secret_auth_tag" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_delivery" DROP CONSTRAINT "notification_delivery_channel_check";--> statement-breakpoint
ALTER TABLE "user_notification_default" ADD COLUMN "roam_events" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "user_notification_preference" ADD COLUMN "roam_events" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "labby_connection" ADD CONSTRAINT "labby_connection_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roam_message" ADD CONSTRAINT "roam_message_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roam_message" ADD CONSTRAINT "roam_message_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roam_message" ADD CONSTRAINT "roam_message_comment_id_issue_activity_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."issue_activity"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roam_account" ADD CONSTRAINT "user_roam_account_user_id_labby_connection_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."labby_connection"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_roam_setting" ADD CONSTRAINT "workspace_roam_setting_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "roam_message_created_idx" ON "roam_message" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD CONSTRAINT "notification_delivery_channel_check" CHECK ("notification_delivery"."channel" IN ('email', 'telegram', 'slack', 'discord', 'roam', 'push'));