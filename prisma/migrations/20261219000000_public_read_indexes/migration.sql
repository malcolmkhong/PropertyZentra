-- Public read-path indexes for listing filters, detail pages and home sections.

CREATE INDEX "Property_status_listingType_postedAt_idx" ON "Property"("status", "listingType", "postedAt");
CREATE INDEX "Property_areaId_status_postedAt_idx" ON "Property"("areaId", "status", "postedAt");
CREATE INDEX "Property_agentId_status_postedAt_idx" ON "Property"("agentId", "status", "postedAt");
CREATE INDEX "Property_projectId_status_postedAt_idx" ON "Property"("projectId", "status", "postedAt");
CREATE INDEX "Transaction_projectId_date_idx" ON "Transaction"("projectId", "date");
CREATE INDEX "Transaction_date_idx" ON "Transaction"("date");
CREATE INDEX "BlogPost_status_publishedAt_idx" ON "BlogPost"("status", "publishedAt");
CREATE INDEX "NewsArticle_status_publishedAt_idx" ON "NewsArticle"("status", "publishedAt");
CREATE INDEX "Project_status_name_idx" ON "Project"("status", "name");
