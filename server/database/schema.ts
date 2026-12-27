import type { DatabaseSync } from 'node:sqlite';

export function initializeCoreSchema(db: DatabaseSync): void {
    db.exec(`
      CREATE TABLE IF NOT EXISTS app_pages_registry (
        page_key TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        route_path TEXT NOT NULL,
        title_fa TEXT NOT NULL,
        module_group TEXT NOT NULL,
        requires_auth INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS feedback_reports (
        id TEXT PRIMARY KEY,
        tracking_code TEXT NOT NULL UNIQUE,
        report_type TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'new',
        priority TEXT NOT NULL DEFAULT 'medium',
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        target_code TEXT NOT NULL,
        page_key TEXT NOT NULL,
        page_title TEXT NOT NULL,
        page_url TEXT NOT NULL,
        module_name TEXT NOT NULL DEFAULT '',
        component_name TEXT NOT NULL DEFAULT '',
        section_name TEXT NOT NULL DEFAULT '',
        element_selector TEXT NOT NULL DEFAULT '',
        element_tag TEXT NOT NULL DEFAULT '',
        element_text TEXT NOT NULL DEFAULT '',
        element_rect_json TEXT,
        trigger_method TEXT NOT NULL DEFAULT 'right_click',
        viewport_width INTEGER NOT NULL DEFAULT 0,
        viewport_height INTEGER NOT NULL DEFAULT 0,
        user_agent TEXT NOT NULL DEFAULT '',
        reporter_user_id TEXT NOT NULL DEFAULT '',
        reporter_name TEXT NOT NULL DEFAULT '',
        reporter_phone TEXT NOT NULL DEFAULT '',
        reporter_role TEXT NOT NULL DEFAULT '',
        admin_note TEXT NOT NULL DEFAULT '',
        has_screenshot INTEGER NOT NULL DEFAULT 0,
        resolved_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_feedback_created_at
        ON feedback_reports (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_feedback_type_status
        ON feedback_reports (report_type, status);
      CREATE INDEX IF NOT EXISTS idx_feedback_page_key
        ON feedback_reports (page_key);
      CREATE INDEX IF NOT EXISTS idx_feedback_target_code
        ON feedback_reports (target_code);

      CREATE TABLE IF NOT EXISTS feedback_attachments (
        id TEXT PRIMARY KEY,
        report_id TEXT NOT NULL REFERENCES feedback_reports(id) ON DELETE CASCADE,
        kind TEXT NOT NULL DEFAULT 'screenshot',
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_path TEXT NOT NULL,
        byte_size INTEGER NOT NULL DEFAULT 0,
        width INTEGER,
        height INTEGER,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_feedback_attachments_report
        ON feedback_attachments (report_id);

      CREATE TABLE IF NOT EXISTS feedback_status_history (
        id TEXT PRIMARY KEY,
        report_id TEXT NOT NULL REFERENCES feedback_reports(id) ON DELETE CASCADE,
        from_status TEXT,
        to_status TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        changed_by TEXT NOT NULL DEFAULT 'system',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_feedback_history_report
        ON feedback_status_history (report_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS users_registry (
        user_id TEXT PRIMARY KEY,
        phone TEXT UNIQUE,
        full_name TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL DEFAULT '',
        province TEXT NOT NULL DEFAULT '',
        shahkar_verified INTEGER NOT NULL DEFAULT 0,
        profile_json TEXT NOT NULL DEFAULT '{}',
        last_login_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bale_chat_links (
        phone TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL UNIQUE,
        linked_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bale_pending_phone_shares (
        chat_id TEXT PRIMARY KEY,
        requested_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activities_registry (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        phone TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL DEFAULT '',
        primary_role TEXT NOT NULL DEFAULT '',
        specialty TEXT NOT NULL DEFAULT '',
        cards_count INTEGER NOT NULL DEFAULT 0,
        activity_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_activities_user_id
        ON activities_registry (user_id);

      CREATE TABLE IF NOT EXISTS system_audit_log (
        id TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        action TEXT NOT NULL,
        actor TEXT NOT NULL DEFAULT 'system',
        summary TEXT NOT NULL DEFAULT '',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_created_at
        ON system_audit_log (created_at DESC);

      CREATE TABLE IF NOT EXISTS user_accounts_state (
        account_scope_key TEXT PRIMARY KEY,
        user_id TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        identifier_value TEXT NOT NULL DEFAULT '',
        password_mock TEXT NOT NULL DEFAULT '',
        profile_json TEXT,
        activity_json TEXT,
        social_profile_json TEXT,
        direct_messages_json TEXT,
        explore_interactions_json TEXT,
        diagnosis_result_json TEXT,
        role_selection_json TEXT,
        follow_up_answers_json TEXT,
        activity_draft_json TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_user_accounts_phone
        ON user_accounts_state (phone);
      CREATE INDEX IF NOT EXISTS idx_user_accounts_identifier
        ON user_accounts_state (identifier_value);
      CREATE INDEX IF NOT EXISTS idx_user_accounts_user_id
        ON user_accounts_state (user_id);

      CREATE TABLE IF NOT EXISTS auth_sessions (
        token_hash TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_auth_sessions_expiry
        ON auth_sessions (expires_at);

      CREATE TABLE IF NOT EXISTS direct_conversations (
        id TEXT PRIMARY KEY,
        participant_one_phone TEXT NOT NULL,
        participant_two_phone TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL,
        UNIQUE (participant_one_phone, participant_two_phone)
      );
      CREATE INDEX IF NOT EXISTS idx_direct_conversations_participants
        ON direct_conversations (participant_one_phone, participant_two_phone, updated_at_ms DESC);

      CREATE TABLE IF NOT EXISTS direct_messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
        sender_phone TEXT NOT NULL,
        recipient_phone TEXT NOT NULL,
        text TEXT NOT NULL DEFAULT '',
        attachment_json TEXT,
        created_at_ms INTEGER NOT NULL,
        read_at_ms INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_direct_messages_conversation
        ON direct_messages (conversation_id, created_at_ms);
      CREATE INDEX IF NOT EXISTS idx_direct_messages_unread
        ON direct_messages (recipient_phone, read_at_ms);
      CREATE INDEX IF NOT EXISTS idx_direct_messages_sender_created
        ON direct_messages (sender_phone, created_at_ms);

      CREATE TABLE IF NOT EXISTS direct_conversation_hides (
        phone TEXT NOT NULL,
        conversation_id TEXT NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
        created_at_ms INTEGER NOT NULL,
        PRIMARY KEY (phone, conversation_id)
      );

      CREATE TABLE IF NOT EXISTS bale_notification_outbox (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL,
        message_text TEXT NOT NULL,
        button_text TEXT NOT NULL DEFAULT '',
        callback_data TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT NOT NULL DEFAULT '',
        next_attempt_at_ms INTEGER NOT NULL,
        created_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_bale_notification_outbox_pending
        ON bale_notification_outbox (status, next_attempt_at_ms, created_at_ms);

      CREATE TABLE IF NOT EXISTS bale_magic_links (
        code TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        target_path TEXT NOT NULL,
        purpose TEXT NOT NULL DEFAULT 'notification',
        expires_at_ms INTEGER NOT NULL,
        used_count INTEGER NOT NULL DEFAULT 0,
        max_uses INTEGER NOT NULL DEFAULT 5,
        created_at_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_bale_magic_links_chat
        ON bale_magic_links (chat_id, expires_at_ms);
      CREATE INDEX IF NOT EXISTS idx_bale_magic_links_expires
        ON bale_magic_links (expires_at_ms);

      CREATE TABLE IF NOT EXISTS bale_callback_intents (
        intent_id TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        target_path TEXT NOT NULL,
        purpose TEXT NOT NULL DEFAULT 'notification',
        expires_at_ms INTEGER NOT NULL,
        created_at_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_bale_callback_intents_chat
        ON bale_callback_intents (chat_id, expires_at_ms);

      CREATE TABLE IF NOT EXISTS role_document_files (
        id TEXT PRIMARY KEY,
        owner_phone TEXT NOT NULL,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        card_id TEXT NOT NULL,
        verdict_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_role_document_owner
        ON role_document_files (owner_phone, created_at);

      CREATE TABLE IF NOT EXISTS admin_reviews_store (
        item_id TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'pending',
        latest_note TEXT NOT NULL DEFAULT '',
        notes_history_json TEXT NOT NULL DEFAULT '[]',
        updated_by TEXT NOT NULL DEFAULT 'system',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS skill_evaluations_store (
        item_id TEXT PRIMARY KEY,
        card_id TEXT NOT NULL DEFAULT '',
        user_id TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        skill_name TEXT NOT NULL DEFAULT '',
        activity_title TEXT NOT NULL DEFAULT '',
        grade TEXT NOT NULL DEFAULT 'pending',
        score_percent INTEGER,
        rubric_version INTEGER NOT NULL DEFAULT 1,
        criteria_scores_json TEXT NOT NULL DEFAULT '{}',
        evaluator_note TEXT NOT NULL DEFAULT '',
        evaluated_by TEXT NOT NULL DEFAULT 'ارزیاب سامانه',
        validity_days INTEGER NOT NULL DEFAULT 0,
        reminder_days_before INTEGER NOT NULL DEFAULT 7,
        valid_until TEXT NOT NULL DEFAULT '',
        reminder_at TEXT NOT NULL DEFAULT '',
        lifecycle_status TEXT NOT NULL DEFAULT 'pending',
        reminder_sent_at TEXT NOT NULL DEFAULT '',
        reminder_response TEXT NOT NULL DEFAULT '',
        renewal_count INTEGER NOT NULL DEFAULT 0,
        last_renewed_at TEXT NOT NULL DEFAULT '',
        continuation_note TEXT NOT NULL DEFAULT '',
        closed_at TEXT NOT NULL DEFAULT '',
        history_json TEXT NOT NULL DEFAULT '[]',
        evaluated_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_skill_evaluations_grade
        ON skill_evaluations_store (grade);
      CREATE INDEX IF NOT EXISTS idx_skill_evaluations_user
        ON skill_evaluations_store (user_id);

      CREATE TABLE IF NOT EXISTS activity_renewal_notifications (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        card_id TEXT NOT NULL DEFAULT '',
        user_id TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        skill_name TEXT NOT NULL DEFAULT '',
        activity_title TEXT NOT NULL DEFAULT '',
        grade TEXT NOT NULL DEFAULT 'pending',
        notification_type TEXT NOT NULL,
        channels_json TEXT NOT NULL DEFAULT '[]',
        message_fa TEXT NOT NULL,
        validity_days INTEGER NOT NULL DEFAULT 0,
        remaining_days INTEGER NOT NULL DEFAULT 0,
        requires_action INTEGER NOT NULL DEFAULT 0,
        action_status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        responded_at TEXT NOT NULL DEFAULT ''
      );

      CREATE INDEX IF NOT EXISTS idx_renewal_notif_item
        ON activity_renewal_notifications (item_id);
      CREATE INDEX IF NOT EXISTS idx_renewal_notif_phone
        ON activity_renewal_notifications (user_phone);
      CREATE INDEX IF NOT EXISTS idx_renewal_notif_user
        ON activity_renewal_notifications (user_id);
      CREATE INDEX IF NOT EXISTS idx_renewal_notif_created
        ON activity_renewal_notifications (created_at DESC);

      CREATE TABLE IF NOT EXISTS system_announcements (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        created_by TEXT NOT NULL DEFAULT 'مدیر سامانه',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_system_announcements_created
        ON system_announcements (created_at DESC);

      CREATE TABLE IF NOT EXISTS system_admins (
        phone TEXT PRIMARY KEY,
        role TEXT NOT NULL CHECK (role IN ('root', 'admin')),
        source TEXT NOT NULL DEFAULT 'manual',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS system_announcement_reads (
        announcement_id TEXT NOT NULL REFERENCES system_announcements(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        read_at TEXT NOT NULL,
        PRIMARY KEY (announcement_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS system_announcement_dismissals (
        announcement_id TEXT NOT NULL REFERENCES system_announcements(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        dismissed_at TEXT NOT NULL,
        PRIMARY KEY (announcement_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS system_announcement_targets (
        announcement_id TEXT PRIMARY KEY REFERENCES system_announcements(id) ON DELETE CASCADE,
        mode TEXT NOT NULL CHECK (mode IN ('all', 'filtered')),
        filters_json TEXT NOT NULL DEFAULT '{}',
        recipient_count INTEGER NOT NULL DEFAULT 0,
        send_via_bale INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS system_announcement_recipients (
        announcement_id TEXT NOT NULL REFERENCES system_announcements(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        PRIMARY KEY (announcement_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_system_announcement_recipients_user
        ON system_announcement_recipients (user_id, announcement_id);

      CREATE TABLE IF NOT EXISTS global_app_state (
        state_key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reference_catalogs (
        catalog_key TEXT PRIMARY KEY,
        title_fa TEXT NOT NULL,
        items_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS groups_registry (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        handle TEXT NOT NULL,
        entity_kind TEXT NOT NULL DEFAULT 'group',
        type_label TEXT NOT NULL DEFAULT 'گروه کنشگری رسانه‌ای',
        initials TEXT NOT NULL DEFAULT 'گر',
        tagline TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        province TEXT NOT NULL DEFAULT 'سراسری',
        city TEXT NOT NULL DEFAULT 'سراسری',
        established_year TEXT NOT NULL DEFAULT '۱۴۰۴',
        verified INTEGER NOT NULL DEFAULT 0,
        focus_areas_json TEXT NOT NULL DEFAULT '[]',
        official_channels_json TEXT NOT NULL DEFAULT '[]',
        initiatives_json TEXT NOT NULL DEFAULT '[]',
        header_data_url TEXT,
        avatar_data_url TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS explore_peer_evaluations (
        id TEXT PRIMARY KEY,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        target_title TEXT NOT NULL,
        activity_item_id TEXT NOT NULL DEFAULT '',
        owner_username TEXT NOT NULL DEFAULT '',
        evaluator_scope_key TEXT NOT NULL,
        evaluator_user_id TEXT NOT NULL DEFAULT '',
        evaluator_name TEXT NOT NULL,
        evaluator_username TEXT NOT NULL DEFAULT '',
        quantity_score INTEGER NOT NULL,
        quality_score INTEGER NOT NULL,
        content_score INTEGER NOT NULL,
        environment_score INTEGER NOT NULL,
        total_score INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(target_type, target_id, evaluator_scope_key)
      );

      CREATE INDEX IF NOT EXISTS idx_explore_peer_evals_target
        ON explore_peer_evaluations(target_type, target_id);

      CREATE TABLE IF NOT EXISTS evaluation_policy_store (
        policy_key TEXT PRIMARY KEY,
        version INTEGER NOT NULL DEFAULT 1,
        payload_json TEXT NOT NULL,
        updated_by TEXT NOT NULL DEFAULT 'system',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS distributor_environment_evaluations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        user_full_name TEXT NOT NULL,
        user_national_code TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        activity_card_id TEXT NOT NULL DEFAULT '',
        activity_title TEXT NOT NULL DEFAULT '',
        environment_id TEXT NOT NULL,
        environment_title TEXT NOT NULL,
        environment_url TEXT NOT NULL DEFAULT '',
        environment_type TEXT NOT NULL,
        is_primary INTEGER NOT NULL DEFAULT 1,
        platform_group_id TEXT NOT NULL DEFAULT '',
        platform_name TEXT NOT NULL DEFAULT '',
        topic_group_id TEXT NOT NULL DEFAULT '',
        topic_name TEXT NOT NULL DEFAULT '',
        evaluator_name TEXT NOT NULL,
        evaluated_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'latest',
        raw_weighted_score REAL NOT NULL DEFAULT 0,
        platform_bonus_percent REAL NOT NULL DEFAULT 0,
        topic_bonus_percent REAL NOT NULL DEFAULT 0,
        final_score INTEGER NOT NULL DEFAULT 0,
        level_key TEXT NOT NULL DEFAULT 'weak',
        level_label TEXT NOT NULL DEFAULT '',
        quality_grade TEXT NOT NULL DEFAULT 'D',
        qualitative_audience INTEGER NOT NULL DEFAULT 0,
        strengths_json TEXT NOT NULL DEFAULT '[]',
        weaknesses_json TEXT NOT NULL DEFAULT '[]',
        amin_report_count INTEGER NOT NULL DEFAULT 0,
        amin_days_awarded INTEGER NOT NULL DEFAULT 0,
        evaluator_note TEXT NOT NULL DEFAULT '',
        details_json TEXT NOT NULL DEFAULT '{}'
      );

      CREATE INDEX IF NOT EXISTS idx_dist_eval_user_env_status
        ON distributor_environment_evaluations(user_id, environment_id, status);
      CREATE INDEX IF NOT EXISTS idx_dist_eval_status_date
        ON distributor_environment_evaluations(status, evaluated_at DESC);

      CREATE TABLE IF NOT EXISTS amin_records_ledger (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        role_title TEXT NOT NULL DEFAULT '',
        period_label TEXT NOT NULL DEFAULT '',
        standard_hours INTEGER NOT NULL DEFAULT 0,
        amin_days INTEGER NOT NULL DEFAULT 0,
        sync_status TEXT NOT NULL DEFAULT 'pending',
        paid_amount_rials INTEGER NOT NULL DEFAULT 0,
        tracking_code TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_amin_ledger_user
        ON amin_records_ledger(user_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS expiry_reminder_dispatches (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        milestone_days INTEGER NOT NULL,
        cycle_key TEXT NOT NULL,
        channels_json TEXT NOT NULL DEFAULT '[]',
        delivery_results_json TEXT NOT NULL DEFAULT '{}',
        sent_at TEXT NOT NULL,
        UNIQUE(item_id, milestone_days, cycle_key)
      );

      CREATE TABLE IF NOT EXISTS renewal_submissions (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        card_id TEXT NOT NULL DEFAULT '',
        user_id TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        actor_name TEXT NOT NULL DEFAULT '',
        skill_name TEXT NOT NULL DEFAULT '',
        activity_title TEXT NOT NULL DEFAULT '',
        status_choice TEXT NOT NULL CHECK (status_choice IN ('completed', 'renew', 'unsure')),
        note TEXT NOT NULL DEFAULT '',
        evidence_links_json TEXT NOT NULL DEFAULT '[]',
        review_status TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'approved', 'rejected')),
        admin_note TEXT NOT NULL DEFAULT '',
        new_validity_days INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        reviewed_at TEXT NOT NULL DEFAULT '',
        reviewed_by TEXT NOT NULL DEFAULT ''
      );

      CREATE INDEX IF NOT EXISTS idx_renewal_submissions_status
        ON renewal_submissions(review_status, created_at DESC);

      CREATE TABLE IF NOT EXISTS explore_card_reviews (
        id TEXT PRIMARY KEY,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        target_title TEXT NOT NULL,
        activity_item_id TEXT NOT NULL DEFAULT '',
        owner_username TEXT NOT NULL DEFAULT '',
        evaluator_scope_key TEXT NOT NULL,
        evaluator_user_id TEXT NOT NULL DEFAULT '',
        evaluator_name TEXT NOT NULL,
        evaluator_username TEXT NOT NULL DEFAULT '',
        review_box TEXT NOT NULL DEFAULT 'public' CHECK (review_box IN ('evaluator', 'public')),
        evaluator_tier TEXT NOT NULL DEFAULT 'public' CHECK (evaluator_tier IN ('A', 'B', 'C', 'public')),
        weight REAL NOT NULL DEFAULT 1,
        role_tag TEXT NOT NULL DEFAULT '',
        quantity_score INTEGER NOT NULL DEFAULT 0,
        quality_score INTEGER NOT NULL DEFAULT 0,
        content_score INTEGER NOT NULL DEFAULT 0,
        environment_score INTEGER NOT NULL DEFAULT 0,
        total_score INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        vetoed INTEGER NOT NULL DEFAULT 0,
        vetoed_by TEXT NOT NULL DEFAULT '',
        vetoed_at TEXT NOT NULL DEFAULT '',
        veto_reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_explore_card_reviews_target
        ON explore_card_reviews(target_type, target_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_explore_card_reviews_owner
        ON explore_card_reviews(owner_username, role_tag);

      CREATE TABLE IF NOT EXISTS explore_review_comments (
        id TEXT PRIMARY KEY,
        review_id TEXT NOT NULL,
        author_scope_key TEXT NOT NULL,
        author_name TEXT NOT NULL,
        author_tier TEXT NOT NULL DEFAULT 'public',
        body TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_explore_review_comments_rev
        ON explore_review_comments(review_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS peer_evaluation_point_ledger (
        id TEXT PRIMARY KEY,
        user_key TEXT NOT NULL,
        user_name TEXT NOT NULL DEFAULT '',
        reason_type TEXT NOT NULL,
        points_delta INTEGER NOT NULL,
        ref_id TEXT NOT NULL DEFAULT '',
        day_key TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_peer_point_ledger_user_day
        ON peer_evaluation_point_ledger(user_key, day_key);

      CREATE TABLE IF NOT EXISTS user_specialist_badges (
        user_key TEXT NOT NULL,
        role_tag TEXT NOT NULL,
        distinct_card_count INTEGER NOT NULL DEFAULT 0,
        granted_at TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (user_key, role_tag)
      );

      CREATE TABLE IF NOT EXISTS user_entity_roles (
        phone TEXT PRIMARY KEY,
        full_name TEXT NOT NULL DEFAULT '',
        entity_role TEXT NOT NULL CHECK (entity_role IN ('developer', 'general_manager', 'official_expert', 'activist')),
        note TEXT NOT NULL DEFAULT '',
        updated_by TEXT NOT NULL DEFAULT 'system',
        updated_at TEXT NOT NULL
      );

      INSERT OR IGNORE INTO user_entity_roles (phone, full_name, entity_role, note, updated_by, updated_at)
      VALUES
        ('09112713098', 'محمد بختیاری', 'developer', 'توسعه‌دهنده و مالک فنی سامانه', 'system', datetime('now')),
        ('09136548063', 'جواد رحیمی', 'general_manager', 'مدیر کل سامانه اشراق', 'system', datetime('now')),
        ('09191963692', 'مرتضی حاجیانی', 'general_manager', 'مدیر کل سامانه اشراق', 'system', datetime('now'));

      CREATE TABLE IF NOT EXISTS explore_review_meta_audits (
        id TEXT PRIMARY KEY,
        review_id TEXT NOT NULL,
        auditor_scope_key TEXT NOT NULL,
        auditor_name TEXT NOT NULL,
        auditor_entity_role TEXT NOT NULL,
        accuracy_score INTEGER NOT NULL DEFAULT 0,
        verdict TEXT NOT NULL CHECK (verdict IN ('endorsed', 'needs_revision', 'vetoed_from_avg', 'rejected')),
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_review_meta_audits_rev
        ON explore_review_meta_audits(review_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS short_links (
        code TEXT PRIMARY KEY,
        target_url TEXT NOT NULL,
        clicks INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_short_links_target
        ON short_links(target_url);

      INSERT OR IGNORE INTO explore_card_reviews (
        id, target_type, target_id, target_title, activity_item_id, owner_username,
        evaluator_scope_key, evaluator_user_id, evaluator_name, evaluator_username,
        review_box, evaluator_tier, weight, role_tag,
        quantity_score, quality_score, content_score, environment_score, total_score,
        note, vetoed, vetoed_by, vetoed_at, veto_reason, created_at, updated_at
      )
      SELECT
        id, target_type, target_id, target_title, activity_item_id, owner_username,
        evaluator_scope_key, evaluator_user_id, evaluator_name, evaluator_username,
        'public', 'public', 1, '',
        quantity_score, quality_score, content_score, environment_score, total_score,
        note, 0, '', '', '', created_at, updated_at
      FROM explore_peer_evaluations;
    `);
    db
      .prepare(
        `UPDATE activity_renewal_notifications
         SET action_status = 'pending'
         WHERE requires_action = 0 AND action_status = 'dismissed' AND responded_at = ''`
      )
      .run();
    try {
      db.exec(`ALTER TABLE explore_card_reviews ADD COLUMN veto_mode TEXT NOT NULL DEFAULT ''`);
    } catch {
      // column already exists
    }
    try {
      db.exec(`ALTER TABLE explore_card_reviews ADD COLUMN evaluator_entity_role TEXT NOT NULL DEFAULT 'activist'`);
    } catch {
      // column already exists
    }
  }
