-- SPDX-License-Identifier: Apache-2.0
-- Baseline schema database ordertower_oms (Tier 3), sinh từ migration 001-039.
-- Chỉ dùng cho database rỗng; dữ liệu nghiệp vụ do seed/API tạo.
-- Trigger tenant dùng hàm trong schema oms để database OMS không phụ thuộc core.
SET ROLE ordertower_app;

--
-- PostgreSQL database dump
--

\restrict mVuusKAn6CPaaC5oedfuwKXZdG2iVYZ5gcmiHfqfJUWWuwIP9VdCmWdZdQhVUz7

-- Dumped from database version 16.16 (Debian 16.16-1.pgdg13+1)
-- Dumped by pg_dump version 16.16 (Debian 16.16-1.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: oms; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA oms;


CREATE FUNCTION oms.ordertower_set_tenant_id() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
     BEGIN
       NEW.tenant_id := COALESCE(NULLIF(current_setting('app.tenant_id', true), ''), 'default');
       RETURN NEW;
     END;
     $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: address_proposals; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.address_proposals (
    id text NOT NULL,
    order_id text NOT NULL,
    status text NOT NULL,
    before_json jsonb NOT NULL,
    after_json jsonb NOT NULL,
    requested_by text NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    decided_by text,
    decided_at timestamp with time zone,
    decision_reason text,
    applied_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text DEFAULT 'rules'::text NOT NULL
);


--
-- Name: ai_assignment_proposals; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.ai_assignment_proposals (
    id text NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL,
    kind text NOT NULL,
    status text NOT NULL,
    items text NOT NULL,
    skipped text DEFAULT '[]'::text NOT NULL,
    overloaded boolean DEFAULT false NOT NULL,
    approval_id text,
    requested_by text NOT NULL,
    requested_at timestamp with time zone NOT NULL,
    decided_by text,
    decided_at timestamp with time zone,
    decision_reason text,
    applied_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: archive_runs; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.archive_runs (
    id text NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL,
    dataset text NOT NULL,
    cutoff_at timestamp with time zone NOT NULL,
    object_key text,
    row_count integer DEFAULT 0 NOT NULL,
    bytes bigint DEFAULT 0 NOT NULL,
    status text NOT NULL,
    error text,
    started_at timestamp with time zone NOT NULL,
    finished_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY oms.archive_runs FORCE ROW LEVEL SECURITY;


--
-- Name: assignments; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.assignments (
    id text NOT NULL,
    order_id text NOT NULL,
    kind text NOT NULL,
    assigned_to text NOT NULL,
    assigned_by text NOT NULL,
    status text NOT NULL,
    cancel_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.assignments FORCE ROW LEVEL SECURITY;


--
-- Name: assistant_conversations; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.assistant_conversations (
    id text NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL,
    user_id text NOT NULL,
    turns jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL
);

ALTER TABLE ONLY oms.assistant_conversations FORCE ROW LEVEL SECURITY;


--
-- Name: assistant_rate_limits; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.assistant_rate_limits (
    tenant_id text DEFAULT 'default'::text NOT NULL,
    user_id text NOT NULL,
    window_start timestamp with time zone NOT NULL,
    count integer DEFAULT 0 NOT NULL
);

ALTER TABLE ONLY oms.assistant_rate_limits FORCE ROW LEVEL SECURITY;


--
-- Name: assistant_write_drafts; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.assistant_write_drafts (
    id text NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL,
    created_by text NOT NULL,
    type text NOT NULL,
    status text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    idempotency_key text NOT NULL,
    payload jsonb NOT NULL,
    result jsonb,
    expires_at timestamp with time zone NOT NULL,
    confirmed_by text,
    confirmed_at timestamp with time zone,
    cancelled_by text,
    cancelled_at timestamp with time zone,
    applied_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY oms.assistant_write_drafts FORCE ROW LEVEL SECURITY;


--
-- Name: audit_outbox; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.audit_outbox (
    id bigint NOT NULL,
    payload jsonb NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 5 NOT NULL,
    next_attempt_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    processed_at timestamp with time zone,
    last_error text
);


--
-- Name: audit_outbox_id_seq; Type: SEQUENCE; Schema: oms; Owner: -
--

ALTER TABLE oms.audit_outbox ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME oms.audit_outbox_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: automation_runs; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.automation_runs (
    id bigint NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL,
    job_name text NOT NULL,
    trigger text NOT NULL,
    status text NOT NULL,
    started_at timestamp with time zone NOT NULL,
    finished_at timestamp with time zone NOT NULL,
    duration_ms integer NOT NULL,
    summary jsonb DEFAULT '{}'::jsonb NOT NULL,
    error text
);

ALTER TABLE ONLY oms.automation_runs FORCE ROW LEVEL SECURITY;


--
-- Name: automation_runs_id_seq; Type: SEQUENCE; Schema: oms; Owner: -
--

ALTER TABLE oms.automation_runs ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME oms.automation_runs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: bi_feedback; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.bi_feedback (
    id text NOT NULL,
    recommendation_id text NOT NULL,
    correct boolean NOT NULL,
    note text,
    recorded_by text NOT NULL,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.bi_feedback FORCE ROW LEVEL SECURITY;


--
-- Name: bi_recommendations; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.bi_recommendations (
    id text NOT NULL,
    anomaly_key text NOT NULL,
    type text NOT NULL,
    sku text,
    channel_id text,
    title text NOT NULL,
    action text NOT NULL,
    reason text NOT NULL,
    inputs jsonb NOT NULL,
    status text NOT NULL,
    decided_by text,
    decided_at timestamp with time zone,
    decision_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.bi_recommendations FORCE ROW LEVEL SECURITY;


--
-- Name: call_logs; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.call_logs (
    id text NOT NULL,
    assignment_id text NOT NULL,
    order_id text NOT NULL,
    caller text NOT NULL,
    result text NOT NULL,
    duration_seconds integer NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL,
    order_action text DEFAULT 'none'::text NOT NULL,
    order_action_detail text,
    cancel_approval_id text
);

ALTER TABLE ONLY oms.call_logs FORCE ROW LEVEL SECURITY;


--
-- Name: channels; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.channels (
    id text NOT NULL,
    name text NOT NULL,
    description text,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.channels FORCE ROW LEVEL SECURITY;


--
-- Name: customers; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.customers (
    id text NOT NULL,
    name text NOT NULL,
    phone text NOT NULL,
    address text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.customers FORCE ROW LEVEL SECURITY;


--
-- Name: delivery_events; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.delivery_events (
    id text NOT NULL,
    shipment_id text NOT NULL,
    order_id text NOT NULL,
    type text NOT NULL,
    note text,
    proof_photo_key text,
    actor text NOT NULL,
    role text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.delivery_events FORCE ROW LEVEL SECURITY;


--
-- Name: drivers; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.drivers (
    id text NOT NULL,
    name text NOT NULL,
    phone text NOT NULL,
    username text NOT NULL,
    vehicle_id text,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.drivers FORCE ROW LEVEL SECURITY;


--
-- Name: dx_score_snapshots; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.dx_score_snapshots (
    id text NOT NULL,
    formula_version text NOT NULL,
    reference_date date,
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    p_score numeric NOT NULL,
    d_score numeric NOT NULL,
    i_score numeric NOT NULL,
    h_score numeric NOT NULL,
    total_score numeric NOT NULL,
    payload jsonb NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.dx_score_snapshots FORCE ROW LEVEL SECURITY;


--
-- Name: id_counters; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.id_counters (
    name text NOT NULL,
    value bigint NOT NULL
);


--
-- Name: inventory; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.inventory (
    sku text NOT NULL,
    name text NOT NULL,
    unit text NOT NULL,
    stock integer NOT NULL,
    reserved integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    unit_price integer,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.inventory FORCE ROW LEVEL SECURITY;


--
-- Name: order_archive_manifest; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.order_archive_manifest (
    order_id text NOT NULL,
    archive_key text NOT NULL,
    archived_at timestamp with time zone NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.order_archive_manifest FORCE ROW LEVEL SECURITY;


--
-- Name: order_history; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.order_history (
    id bigint NOT NULL,
    order_id text NOT NULL,
    from_state text,
    to_state text NOT NULL,
    actor text NOT NULL,
    role text NOT NULL,
    reason text,
    handling text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL,
    source_ref text
);

ALTER TABLE ONLY oms.order_history FORCE ROW LEVEL SECURITY;


--
-- Name: order_history_id_seq; Type: SEQUENCE; Schema: oms; Owner: -
--

ALTER TABLE oms.order_history ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME oms.order_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: orders; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.orders (
    id text NOT NULL,
    idempotency_key text NOT NULL,
    customer text NOT NULL,
    items jsonb NOT NULL,
    state text NOT NULL,
    address jsonb,
    address_trust integer,
    address_level text,
    workflow_instance_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    channel_id text,
    customer_id text,
    phone text,
    deadline timestamp with time zone,
    total integer DEFAULT 0 NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL,
    routed_to_cskh_at timestamp with time zone
);

ALTER TABLE ONLY oms.orders FORCE ROW LEVEL SECURITY;


--
-- Name: outbox_events; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.outbox_events (
    id bigint NOT NULL,
    event_type text NOT NULL,
    aggregate_type text NOT NULL,
    aggregate_id text NOT NULL,
    payload jsonb NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 5 NOT NULL,
    next_attempt_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    processed_at timestamp with time zone,
    last_error text,
    tenant_id text DEFAULT 'default'::text NOT NULL
);


--
-- Name: outbox_events_id_seq; Type: SEQUENCE; Schema: oms; Owner: -
--

ALTER TABLE oms.outbox_events ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME oms.outbox_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: restricted_flags; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.restricted_flags (
    id text NOT NULL,
    order_id text NOT NULL,
    customer_id text,
    customer_phone text,
    status text NOT NULL,
    source text NOT NULL,
    reason text,
    created_by text NOT NULL,
    decided_by text,
    decided_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.restricted_flags FORCE ROW LEVEL SECURITY;


--
-- Name: returns; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.returns (
    id text NOT NULL,
    order_id text NOT NULL,
    reason text NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.returns FORCE ROW LEVEL SECURITY;


--
-- Name: shipment_history; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.shipment_history (
    id bigint NOT NULL,
    shipment_id text NOT NULL,
    from_state text,
    to_state text NOT NULL,
    actor text NOT NULL,
    role text NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.shipment_history FORCE ROW LEVEL SECURITY;


--
-- Name: shipment_history_id_seq; Type: SEQUENCE; Schema: oms; Owner: -
--

ALTER TABLE oms.shipment_history ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME oms.shipment_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: shipments; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.shipments (
    id text NOT NULL,
    order_id text NOT NULL,
    status text NOT NULL,
    driver_id text,
    vehicle_id text,
    proof_photo_key text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    proof_photo_file_id text,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.shipments FORCE ROW LEVEL SECURITY;


--
-- Name: telemetry_readings; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.telemetry_readings (
    id text NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL,
    device_id text NOT NULL,
    vehicle_id text NOT NULL,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    temperature_c double precision,
    battery_pct double precision,
    source text DEFAULT 'device'::text NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    recorded_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY oms.telemetry_readings FORCE ROW LEVEL SECURITY;


--
-- Name: tickets; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.tickets (
    id text NOT NULL,
    customer text NOT NULL,
    order_id text NOT NULL,
    type text NOT NULL,
    channel text NOT NULL,
    content text NOT NULL,
    status text NOT NULL,
    handler text NOT NULL,
    needs_call boolean DEFAULT false NOT NULL,
    created_by text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    closed_at timestamp with time zone,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.tickets FORCE ROW LEVEL SECURITY;


--
-- Name: vehicles; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.vehicles (
    id text NOT NULL,
    plate text NOT NULL,
    type text NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id text DEFAULT 'default'::text NOT NULL
);

ALTER TABLE ONLY oms.vehicles FORCE ROW LEVEL SECURITY;


--
-- Name: workflow_compensations; Type: TABLE; Schema: oms; Owner: -
--

CREATE TABLE oms.workflow_compensations (
    id bigint NOT NULL,
    action text NOT NULL,
    payload jsonb NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 5 NOT NULL,
    next_attempt_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    processed_at timestamp with time zone,
    last_error text,
    tenant_id text DEFAULT 'default'::text NOT NULL
);


--
-- Name: workflow_compensations_id_seq; Type: SEQUENCE; Schema: oms; Owner: -
--

ALTER TABLE oms.workflow_compensations ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME oms.workflow_compensations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: address_proposals address_proposals_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.address_proposals
    ADD CONSTRAINT address_proposals_pkey PRIMARY KEY (id);


--
-- Name: ai_assignment_proposals ai_assignment_proposals_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.ai_assignment_proposals
    ADD CONSTRAINT ai_assignment_proposals_pkey PRIMARY KEY (id);


--
-- Name: archive_runs archive_runs_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.archive_runs
    ADD CONSTRAINT archive_runs_pkey PRIMARY KEY (id);


--
-- Name: assignments assignments_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.assignments
    ADD CONSTRAINT assignments_pkey PRIMARY KEY (id);


--
-- Name: assistant_conversations assistant_conversations_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.assistant_conversations
    ADD CONSTRAINT assistant_conversations_pkey PRIMARY KEY (tenant_id, id);


--
-- Name: assistant_rate_limits assistant_rate_limits_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.assistant_rate_limits
    ADD CONSTRAINT assistant_rate_limits_pkey PRIMARY KEY (tenant_id, user_id, window_start);


--
-- Name: assistant_write_drafts assistant_write_drafts_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.assistant_write_drafts
    ADD CONSTRAINT assistant_write_drafts_pkey PRIMARY KEY (tenant_id, id);


--
-- Name: assistant_write_drafts assistant_write_drafts_tenant_id_idempotency_key_key; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.assistant_write_drafts
    ADD CONSTRAINT assistant_write_drafts_tenant_id_idempotency_key_key UNIQUE (tenant_id, idempotency_key);


--
-- Name: audit_outbox audit_outbox_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.audit_outbox
    ADD CONSTRAINT audit_outbox_pkey PRIMARY KEY (id);


--
-- Name: automation_runs automation_runs_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.automation_runs
    ADD CONSTRAINT automation_runs_pkey PRIMARY KEY (id);


--
-- Name: bi_feedback bi_feedback_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.bi_feedback
    ADD CONSTRAINT bi_feedback_pkey PRIMARY KEY (id);


--
-- Name: bi_feedback bi_feedback_recommendation_id_key; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.bi_feedback
    ADD CONSTRAINT bi_feedback_recommendation_id_key UNIQUE (recommendation_id);


--
-- Name: bi_recommendations bi_recommendations_anomaly_key_key; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.bi_recommendations
    ADD CONSTRAINT bi_recommendations_anomaly_key_key UNIQUE (anomaly_key);


--
-- Name: bi_recommendations bi_recommendations_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.bi_recommendations
    ADD CONSTRAINT bi_recommendations_pkey PRIMARY KEY (id);


--
-- Name: call_logs call_logs_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.call_logs
    ADD CONSTRAINT call_logs_pkey PRIMARY KEY (id);


--
-- Name: channels channels_name_key; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.channels
    ADD CONSTRAINT channels_name_key UNIQUE (name);


--
-- Name: channels channels_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.channels
    ADD CONSTRAINT channels_pkey PRIMARY KEY (id);


--
-- Name: customers customers_phone_key; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.customers
    ADD CONSTRAINT customers_phone_key UNIQUE (phone);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: delivery_events delivery_events_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.delivery_events
    ADD CONSTRAINT delivery_events_pkey PRIMARY KEY (id);


--
-- Name: drivers drivers_phone_key; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.drivers
    ADD CONSTRAINT drivers_phone_key UNIQUE (phone);


--
-- Name: drivers drivers_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.drivers
    ADD CONSTRAINT drivers_pkey PRIMARY KEY (id);


--
-- Name: drivers drivers_username_key; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.drivers
    ADD CONSTRAINT drivers_username_key UNIQUE (username);


--
-- Name: dx_score_snapshots dx_score_snapshots_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.dx_score_snapshots
    ADD CONSTRAINT dx_score_snapshots_pkey PRIMARY KEY (id);


--
-- Name: id_counters id_counters_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.id_counters
    ADD CONSTRAINT id_counters_pkey PRIMARY KEY (name);


--
-- Name: inventory inventory_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.inventory
    ADD CONSTRAINT inventory_pkey PRIMARY KEY (sku);


--
-- Name: order_archive_manifest order_archive_manifest_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.order_archive_manifest
    ADD CONSTRAINT order_archive_manifest_pkey PRIMARY KEY (order_id);


--
-- Name: order_history order_history_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.order_history
    ADD CONSTRAINT order_history_pkey PRIMARY KEY (id);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: outbox_events outbox_events_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.outbox_events
    ADD CONSTRAINT outbox_events_pkey PRIMARY KEY (id);


--
-- Name: restricted_flags restricted_flags_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.restricted_flags
    ADD CONSTRAINT restricted_flags_pkey PRIMARY KEY (id);


--
-- Name: returns returns_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.returns
    ADD CONSTRAINT returns_pkey PRIMARY KEY (id);


--
-- Name: shipment_history shipment_history_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.shipment_history
    ADD CONSTRAINT shipment_history_pkey PRIMARY KEY (id);


--
-- Name: shipments shipments_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.shipments
    ADD CONSTRAINT shipments_pkey PRIMARY KEY (id);


--
-- Name: telemetry_readings telemetry_readings_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.telemetry_readings
    ADD CONSTRAINT telemetry_readings_pkey PRIMARY KEY (id);


--
-- Name: tickets tickets_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.tickets
    ADD CONSTRAINT tickets_pkey PRIMARY KEY (id);


--
-- Name: vehicles vehicles_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.vehicles
    ADD CONSTRAINT vehicles_pkey PRIMARY KEY (id);


--
-- Name: vehicles vehicles_plate_key; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.vehicles
    ADD CONSTRAINT vehicles_plate_key UNIQUE (plate);


--
-- Name: workflow_compensations workflow_compensations_pkey; Type: CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.workflow_compensations
    ADD CONSTRAINT workflow_compensations_pkey PRIMARY KEY (id);


--
-- Name: idx_address_proposals_order_id; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_address_proposals_order_id ON oms.address_proposals USING btree (order_id);


--
-- Name: idx_address_proposals_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_address_proposals_status ON oms.address_proposals USING btree (status);


--
-- Name: idx_ai_assignment_proposals_kind; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_ai_assignment_proposals_kind ON oms.ai_assignment_proposals USING btree (kind);


--
-- Name: idx_ai_assignment_proposals_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_ai_assignment_proposals_status ON oms.ai_assignment_proposals USING btree (status);


--
-- Name: idx_archive_runs_tenant_started; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_archive_runs_tenant_started ON oms.archive_runs USING btree (tenant_id, started_at DESC);


--
-- Name: idx_assignments_assigned_to; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_assignments_assigned_to ON oms.assignments USING btree (assigned_to);


--
-- Name: idx_assignments_kind; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_assignments_kind ON oms.assignments USING btree (kind);


--
-- Name: idx_assignments_order_id; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_assignments_order_id ON oms.assignments USING btree (order_id);


--
-- Name: idx_assignments_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_assignments_status ON oms.assignments USING btree (status);


--
-- Name: idx_assignments_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_assignments_tenant ON oms.assignments USING btree (tenant_id);


--
-- Name: idx_assistant_conversations_expiry; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_assistant_conversations_expiry ON oms.assistant_conversations USING btree (expires_at);


--
-- Name: idx_assistant_conversations_user; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_assistant_conversations_user ON oms.assistant_conversations USING btree (tenant_id, user_id, updated_at DESC);


--
-- Name: idx_assistant_rate_limits_window; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_assistant_rate_limits_window ON oms.assistant_rate_limits USING btree (window_start);


--
-- Name: idx_assistant_write_drafts_expiry; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_assistant_write_drafts_expiry ON oms.assistant_write_drafts USING btree (expires_at);


--
-- Name: idx_assistant_write_drafts_user; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_assistant_write_drafts_user ON oms.assistant_write_drafts USING btree (tenant_id, created_by, status, updated_at DESC);


--
-- Name: idx_audit_outbox_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_audit_outbox_status ON oms.audit_outbox USING btree (status, next_attempt_at);


--
-- Name: idx_automation_runs_job_started; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_automation_runs_job_started ON oms.automation_runs USING btree (job_name, started_at);


--
-- Name: idx_bi_feedback_recommendation_id; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_bi_feedback_recommendation_id ON oms.bi_feedback USING btree (recommendation_id);


--
-- Name: idx_bi_feedback_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_bi_feedback_tenant ON oms.bi_feedback USING btree (tenant_id);


--
-- Name: idx_bi_recommendations_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_bi_recommendations_status ON oms.bi_recommendations USING btree (status);


--
-- Name: idx_bi_recommendations_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_bi_recommendations_tenant ON oms.bi_recommendations USING btree (tenant_id);


--
-- Name: idx_bi_recommendations_type; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_bi_recommendations_type ON oms.bi_recommendations USING btree (type);


--
-- Name: idx_call_logs_assignment_id; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_call_logs_assignment_id ON oms.call_logs USING btree (assignment_id);


--
-- Name: idx_call_logs_caller; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_call_logs_caller ON oms.call_logs USING btree (caller);


--
-- Name: idx_call_logs_order_id; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_call_logs_order_id ON oms.call_logs USING btree (order_id);


--
-- Name: idx_call_logs_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_call_logs_tenant ON oms.call_logs USING btree (tenant_id);


--
-- Name: idx_channels_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_channels_status ON oms.channels USING btree (status);


--
-- Name: idx_channels_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_channels_tenant ON oms.channels USING btree (tenant_id);


--
-- Name: idx_customers_phone; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_customers_phone ON oms.customers USING btree (phone);


--
-- Name: idx_customers_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_customers_tenant ON oms.customers USING btree (tenant_id);


--
-- Name: idx_delivery_events_order_id; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_delivery_events_order_id ON oms.delivery_events USING btree (order_id);


--
-- Name: idx_delivery_events_shipment_id; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_delivery_events_shipment_id ON oms.delivery_events USING btree (shipment_id);


--
-- Name: idx_delivery_events_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_delivery_events_tenant ON oms.delivery_events USING btree (tenant_id);


--
-- Name: idx_delivery_events_type; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_delivery_events_type ON oms.delivery_events USING btree (type);


--
-- Name: idx_drivers_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_drivers_status ON oms.drivers USING btree (status);


--
-- Name: idx_drivers_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_drivers_tenant ON oms.drivers USING btree (tenant_id);


--
-- Name: idx_dx_score_snapshots_computed_at; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_dx_score_snapshots_computed_at ON oms.dx_score_snapshots USING btree (computed_at);


--
-- Name: idx_dx_score_snapshots_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_dx_score_snapshots_tenant ON oms.dx_score_snapshots USING btree (tenant_id);


--
-- Name: idx_inventory_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_inventory_tenant ON oms.inventory USING btree (tenant_id);


--
-- Name: idx_oms_outbox_events_aggregate; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_oms_outbox_events_aggregate ON oms.outbox_events USING btree (aggregate_type, aggregate_id);


--
-- Name: idx_oms_outbox_events_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_oms_outbox_events_status ON oms.outbox_events USING btree (status, next_attempt_at);


--
-- Name: idx_oms_workflow_compensations_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_oms_workflow_compensations_status ON oms.workflow_compensations USING btree (status, next_attempt_at);


--
-- Name: idx_order_archive_manifest_key; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_order_archive_manifest_key ON oms.order_archive_manifest USING btree (archive_key);


--
-- Name: idx_order_archive_manifest_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_order_archive_manifest_tenant ON oms.order_archive_manifest USING btree (tenant_id);


--
-- Name: idx_order_history_source_ref; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_order_history_source_ref ON oms.order_history USING btree (order_id, source_ref) WHERE (source_ref IS NOT NULL);


--
-- Name: idx_order_history_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_order_history_tenant ON oms.order_history USING btree (tenant_id);


--
-- Name: idx_orders_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_orders_tenant ON oms.orders USING btree (tenant_id);


--
-- Name: idx_restricted_flags_customer_phone; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_restricted_flags_customer_phone ON oms.restricted_flags USING btree (customer_phone);


--
-- Name: idx_restricted_flags_order_id; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_restricted_flags_order_id ON oms.restricted_flags USING btree (order_id);


--
-- Name: idx_restricted_flags_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_restricted_flags_status ON oms.restricted_flags USING btree (status);


--
-- Name: idx_restricted_flags_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_restricted_flags_tenant ON oms.restricted_flags USING btree (tenant_id);


--
-- Name: idx_returns_order_id; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_returns_order_id ON oms.returns USING btree (order_id);


--
-- Name: idx_returns_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_returns_status ON oms.returns USING btree (status);


--
-- Name: idx_returns_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_returns_tenant ON oms.returns USING btree (tenant_id);


--
-- Name: idx_shipment_history_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_shipment_history_tenant ON oms.shipment_history USING btree (tenant_id);


--
-- Name: idx_shipments_order_id; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_shipments_order_id ON oms.shipments USING btree (order_id);


--
-- Name: idx_shipments_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_shipments_status ON oms.shipments USING btree (status);


--
-- Name: idx_shipments_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_shipments_tenant ON oms.shipments USING btree (tenant_id);


--
-- Name: idx_telemetry_tenant_recorded; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_telemetry_tenant_recorded ON oms.telemetry_readings USING btree (tenant_id, recorded_at DESC);


--
-- Name: idx_telemetry_vehicle_recorded; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_telemetry_vehicle_recorded ON oms.telemetry_readings USING btree (vehicle_id, recorded_at DESC);


--
-- Name: idx_tickets_needs_call; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_tickets_needs_call ON oms.tickets USING btree (needs_call);


--
-- Name: idx_tickets_order_id; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_tickets_order_id ON oms.tickets USING btree (order_id);


--
-- Name: idx_tickets_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_tickets_status ON oms.tickets USING btree (status);


--
-- Name: idx_tickets_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_tickets_tenant ON oms.tickets USING btree (tenant_id);


--
-- Name: idx_tickets_type; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_tickets_type ON oms.tickets USING btree (type);


--
-- Name: idx_vehicles_status; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_vehicles_status ON oms.vehicles USING btree (status);


--
-- Name: idx_vehicles_tenant; Type: INDEX; Schema: oms; Owner: -
--

CREATE INDEX idx_vehicles_tenant ON oms.vehicles USING btree (tenant_id);


--
-- Name: ux_orders_tenant_idempotency; Type: INDEX; Schema: oms; Owner: -
--

CREATE UNIQUE INDEX ux_orders_tenant_idempotency ON oms.orders USING btree (tenant_id, idempotency_key);


--
-- Name: archive_runs trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.archive_runs FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: assignments trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.assignments FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: assistant_conversations trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.assistant_conversations FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: assistant_rate_limits trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.assistant_rate_limits FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: assistant_write_drafts trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.assistant_write_drafts FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: automation_runs trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.automation_runs FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: bi_feedback trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.bi_feedback FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: bi_recommendations trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.bi_recommendations FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: call_logs trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.call_logs FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: channels trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.channels FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: customers trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.customers FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: delivery_events trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.delivery_events FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: drivers trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.drivers FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: dx_score_snapshots trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.dx_score_snapshots FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: inventory trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.inventory FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: order_archive_manifest trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.order_archive_manifest FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: order_history trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.order_history FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: orders trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.orders FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: restricted_flags trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.restricted_flags FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: returns trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.returns FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: shipment_history trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.shipment_history FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: shipments trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.shipments FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: telemetry_readings trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.telemetry_readings FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: tickets trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.tickets FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: vehicles trg_tenant_id; Type: TRIGGER; Schema: oms; Owner: -
--

CREATE TRIGGER trg_tenant_id BEFORE INSERT ON oms.vehicles FOR EACH ROW EXECUTE FUNCTION oms.ordertower_set_tenant_id();


--
-- Name: order_history order_history_order_id_fkey; Type: FK CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.order_history
    ADD CONSTRAINT order_history_order_id_fkey FOREIGN KEY (order_id) REFERENCES oms.orders(id) ON DELETE CASCADE;


--
-- Name: shipment_history shipment_history_shipment_id_fkey; Type: FK CONSTRAINT; Schema: oms; Owner: -
--

ALTER TABLE ONLY oms.shipment_history
    ADD CONSTRAINT shipment_history_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES oms.shipments(id) ON DELETE CASCADE;


--
-- Name: archive_runs; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.archive_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: assignments; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.assignments ENABLE ROW LEVEL SECURITY;

--
-- Name: assistant_conversations; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.assistant_conversations ENABLE ROW LEVEL SECURITY;

--
-- Name: assistant_rate_limits; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.assistant_rate_limits ENABLE ROW LEVEL SECURITY;

--
-- Name: assistant_write_drafts; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.assistant_write_drafts ENABLE ROW LEVEL SECURITY;

--
-- Name: automation_runs; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.automation_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: bi_feedback; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.bi_feedback ENABLE ROW LEVEL SECURITY;

--
-- Name: bi_recommendations; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.bi_recommendations ENABLE ROW LEVEL SECURITY;

--
-- Name: call_logs; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.call_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: channels; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.channels ENABLE ROW LEVEL SECURITY;

--
-- Name: customers; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.customers ENABLE ROW LEVEL SECURITY;

--
-- Name: delivery_events; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.delivery_events ENABLE ROW LEVEL SECURITY;

--
-- Name: drivers; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.drivers ENABLE ROW LEVEL SECURITY;

--
-- Name: dx_score_snapshots; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.dx_score_snapshots ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.inventory ENABLE ROW LEVEL SECURITY;

--
-- Name: order_archive_manifest; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.order_archive_manifest ENABLE ROW LEVEL SECURITY;

--
-- Name: order_history; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.order_history ENABLE ROW LEVEL SECURITY;

--
-- Name: orders; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.orders ENABLE ROW LEVEL SECURITY;

--
-- Name: restricted_flags; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.restricted_flags ENABLE ROW LEVEL SECURITY;

--
-- Name: returns; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.returns ENABLE ROW LEVEL SECURITY;

--
-- Name: shipment_history; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.shipment_history ENABLE ROW LEVEL SECURITY;

--
-- Name: shipments; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.shipments ENABLE ROW LEVEL SECURITY;

--
-- Name: telemetry_readings; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.telemetry_readings ENABLE ROW LEVEL SECURITY;

--
-- Name: archive_runs tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.archive_runs USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: assignments tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.assignments USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: assistant_conversations tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.assistant_conversations USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: assistant_rate_limits tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.assistant_rate_limits USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: assistant_write_drafts tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.assistant_write_drafts USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: automation_runs tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.automation_runs USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: bi_feedback tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.bi_feedback USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: bi_recommendations tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.bi_recommendations USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: call_logs tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.call_logs USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: channels tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.channels USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: customers tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.customers USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: delivery_events tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.delivery_events USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: drivers tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.drivers USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: dx_score_snapshots tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.dx_score_snapshots USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: inventory tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.inventory USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: order_archive_manifest tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.order_archive_manifest USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: order_history tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.order_history USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: orders tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.orders USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: restricted_flags tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.restricted_flags USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: returns tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.returns USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: shipment_history tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.shipment_history USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: shipments tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.shipments USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: telemetry_readings tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.telemetry_readings USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: tickets tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.tickets USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: vehicles tenant_isolation; Type: POLICY; Schema: oms; Owner: -
--

CREATE POLICY tenant_isolation ON oms.vehicles USING ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text))) WITH CHECK ((tenant_id = COALESCE(NULLIF(current_setting('app.tenant_id'::text, true), ''::text), 'default'::text)));


--
-- Name: tickets; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.tickets ENABLE ROW LEVEL SECURITY;

--
-- Name: vehicles; Type: ROW SECURITY; Schema: oms; Owner: -
--

ALTER TABLE oms.vehicles ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

\unrestrict mVuusKAn6CPaaC5oedfuwKXZdG2iVYZ5gcmiHfqfJUWWuwIP9VdCmWdZdQhVUz7


-- ---------------------------------------------------------------------------
-- Lịch sử migration: baseline đã gồm toàn bộ schema tới 039. Các migration
-- 040+ được chạy bởi db-migrate theo scope core/oms.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  version TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (version)
);

INSERT INTO public.schema_migrations (version) VALUES
  ('001_init'),
  ('002_shipments'),
  ('003_vehicles'),
  ('004_drivers'),
  ('005_delivery_events'),
  ('006_channels'),
  ('007_returns'),
  ('008_customers'),
  ('009_order_fields'),
  ('010_assignments_call_logs'),
  ('011_restricted_flags'),
  ('012_bi'),
  ('013_tickets'),
  ('014_files'),
  ('015_workflow_active_versions'),
  ('016_transactions_outbox'),
  ('017_tenancy_rls'),
  ('018_telemetry_twin'),
  ('019_address_proposals'),
  ('019_lakehouse_archive'),
  ('020_address_proposals_source'),
  ('021_lakehouse_archive'),
  ('022_automation'),
  ('023_ai_assignment_proposals'),
  ('024_assistant_conversations'),
  ('025_assistant_rate_limits'),
  ('026_assistant_write_drafts'),
  ('027_call_log_order_action'),
  ('027_order_history_source_ref'),
  ('028_order_routed_to_cskh'),
  ('029_call_log_cancel_approval'),
  ('030_order_history_source_ref'),
  ('031_schema_split'),
  ('032_oms_schema'),
  ('033_oms_grants'),
  ('034_audit_outbox'),
  ('035_outbox_relay_policy'),
  ('036_oms_audit_outbox'),
  ('037_oms_id_counters'),
  ('038_oms_outbox'),
  ('039_workflow_compensations')
ON CONFLICT (version) DO NOTHING;
