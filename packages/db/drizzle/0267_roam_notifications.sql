CREATE TABLE "roam_link_request" (
	"code" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"roam_id" text NOT NULL,
	"roam_user_id" text,
	"name" text,
	"roam_name" text,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "roam_link_request_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "user_roam_account" (
	"user_id" text NOT NULL,
	"roam_id" text NOT NULL,
	"roam_user_id" text NOT NULL,
	"name" text,
	"roam_name" text,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_roam_account_user_id_roam_id_pk" PRIMARY KEY("user_id","roam_id"),
	CONSTRAINT "user_roam_account_roam_user_unique" UNIQUE("roam_id","roam_user_id")
);
--> statement-breakpoint
CREATE TABLE "workspace_roam_setting" (
	"workspace_id" integer PRIMARY KEY NOT NULL,
	"ciphertext" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"redacted" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_delivery" DROP CONSTRAINT "notification_delivery_channel_check";--> statement-breakpoint
ALTER TABLE "user_notification_default" ADD COLUMN "roam_events" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "user_notification_preference" ADD COLUMN "roam_events" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "roam_link_request" ADD CONSTRAINT "roam_link_request_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roam_account" ADD CONSTRAINT "user_roam_account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_roam_setting" ADD CONSTRAINT "workspace_roam_setting_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD CONSTRAINT "notification_delivery_channel_check" CHECK ("notification_delivery"."channel" IN ('email', 'telegram', 'slack', 'discord', 'roam', 'push'));