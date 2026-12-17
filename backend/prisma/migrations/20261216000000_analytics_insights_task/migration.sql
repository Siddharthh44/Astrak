ALTER TABLE "ai_interactions" DROP CONSTRAINT "ai_interactions_task_check";
ALTER TABLE "ai_interactions" ADD CONSTRAINT "ai_interactions_task_check" CHECK ("task" IN ('operations-assistant','management-summary','maintenance-risk','idle-redeployment','data-quality','allocation-recommendation','maintenance-summary','equipment-insights','analytics-insights'));
