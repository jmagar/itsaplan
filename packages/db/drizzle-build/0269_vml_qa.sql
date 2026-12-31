CREATE TABLE "vml_qa_issue" (
	"owner_user_id" text NOT NULL,
	"issue_id" integer NOT NULL,
	"key" text NOT NULL,
	"start_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vml_qa_issue_owner_user_id_issue_id_pk" PRIMARY KEY("owner_user_id","issue_id")
);
--> statement-breakpoint
ALTER TABLE "labby_session" ADD COLUMN "purpose" text;--> statement-breakpoint
ALTER TABLE "vml_qa_issue" ADD CONSTRAINT "vml_qa_issue_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vml_qa_issue" ADD CONSTRAINT "vml_qa_issue_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE cascade ON UPDATE no action;