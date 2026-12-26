-- Initial schema for a new hosted PostgreSQL database.
CREATE TABLE public.companies (
    id uuid NOT NULL,
    name character varying(150) NOT NULL,
    legal_name character varying(200),
    email character varying(255),
    country character varying(2) NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    brand_color character varying(7) DEFAULT '#117b70'::character varying NOT NULL,
    brand_logo bytea,
    CONSTRAINT companies_brand_color_check CHECK (((brand_color)::text ~ '^#[0-9a-fA-F]{6}$'::text))
);


--
-- Name: company_change_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company_change_events (
    id uuid NOT NULL,
    request_id uuid NOT NULL,
    status character varying(20) NOT NULL,
    note character varying(1000),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: company_change_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company_change_requests (
    id uuid NOT NULL,
    company_id uuid NOT NULL,
    title character varying(120) NOT NULL,
    description character varying(2000) NOT NULL,
    status character varying(20) NOT NULL,
    quote_amount numeric(12,2),
    quote_notes character varying(1000),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    category character varying(20) DEFAULT 'SUGGESTION'::character varying NOT NULL,
    CONSTRAINT company_change_requests_category_check CHECK (((category)::text = ANY ((ARRAY['BUG'::character varying, 'SUGGESTION'::character varying, 'FEATURE'::character varying])::text[]))),
    CONSTRAINT company_change_requests_quote_amount_check CHECK ((quote_amount >= (0)::numeric)),
    CONSTRAINT company_change_requests_status_check CHECK (((status)::text = ANY ((ARRAY['REQUESTED'::character varying, 'IN_REVIEW'::character varying, 'QUOTED'::character varying, 'APPROVED'::character varying, 'DECLINED'::character varying, 'COMPLETED'::character varying])::text[])))
);


--
-- Name: company_memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company_memberships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role character varying(20) NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT company_memberships_role_check CHECK (((role)::text = ANY ((ARRAY['OWNER'::character varying, 'ADMIN'::character varying, 'EMPLOYEE'::character varying])::text[]))),
    CONSTRAINT company_memberships_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- Name: company_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company_subscriptions (
    company_id uuid NOT NULL,
    plan_code character varying(30) NOT NULL,
    monthly_amount numeric(12,2) NOT NULL,
    status character varying(20) NOT NULL,
    paid_through date NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT company_subscriptions_monthly_amount_check CHECK ((monthly_amount > (0)::numeric)),
    CONSTRAINT company_subscriptions_status_check CHECK (((status)::text = ANY ((ARRAY['TRIAL'::character varying, 'ACTIVE'::character varying, 'PAUSED'::character varying, 'CANCELLED'::character varying])::text[])))
);


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    full_name character varying(150) NOT NULL,
    email character varying(255),
    phone character varying(30),
    driver_license_number character varying(60),
    driver_license_country character(2),
    driver_license_expires_on date,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT customers_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- Name: platform_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_plans (
    code character varying(30) NOT NULL,
    name character varying(80) NOT NULL,
    monthly_amount numeric(12,2) NOT NULL,
    suggested_vehicles integer NOT NULL,
    CONSTRAINT platform_plans_monthly_amount_check CHECK ((monthly_amount > (0)::numeric)),
    CONSTRAINT platform_plans_suggested_vehicles_check CHECK ((suggested_vehicles > 0))
);


--
-- Name: rental_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rental_payments (
    id uuid NOT NULL,
    company_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    entry_type character varying(20) NOT NULL,
    method character varying(20) NOT NULL,
    amount numeric(14,2) NOT NULL,
    note character varying(1000),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT rental_payments_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT rental_payments_entry_type_check CHECK (((entry_type)::text = ANY ((ARRAY['PAYMENT'::character varying, 'BOOKING_DEPOSIT'::character varying, 'PAYMENT_REFUND'::character varying, 'DEPOSIT'::character varying, 'DEPOSIT_REFUND'::character varying])::text[]))),
    CONSTRAINT rental_payments_method_check CHECK (((method)::text = ANY ((ARRAY['CASH'::character varying, 'CARD'::character varying, 'TRANSFER'::character varying, 'OTHER'::character varying])::text[])))
);


--
-- Name: reservation_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservation_media (
    id uuid NOT NULL,
    company_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    handover_kind character varying(10) NOT NULL,
    file_name character varying(180) NOT NULL,
    content_type character varying(40) NOT NULL,
    file_size integer NOT NULL,
    content bytea NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT reservation_media_file_size_check CHECK (((file_size > 0) AND (file_size <= 26214400))),
    CONSTRAINT reservation_media_handover_kind_check CHECK (((handover_kind)::text = ANY ((ARRAY['PICKUP'::character varying, 'RETURN'::character varying])::text[])))
);


--
-- Name: reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    daily_rate numeric(12,2) NOT NULL,
    rental_days integer NOT NULL,
    total_amount numeric(14,2) NOT NULL,
    currency character(3) NOT NULL,
    status character varying(20) DEFAULT 'CONFIRMED'::character varying NOT NULL,
    note character varying(1000),
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    picked_up_at timestamp with time zone,
    pickup_mileage numeric(12,2),
    pickup_fuel_percent integer,
    pickup_notes character varying(1000),
    returned_at timestamp with time zone,
    return_mileage numeric(12,2),
    return_fuel_percent integer,
    return_notes character varying(1000),
    payment_plan character varying(20),
    archived_at timestamp with time zone,
    CONSTRAINT chk_reservation_amounts CHECK (((daily_rate > (0)::numeric) AND (rental_days > 0) AND (total_amount > (0)::numeric))),
    CONSTRAINT chk_reservation_period CHECK ((ends_at > starts_at)),
    CONSTRAINT reservations_check CHECK ((return_mileage >= pickup_mileage)),
    CONSTRAINT reservations_payment_plan_check CHECK (((payment_plan)::text = ANY ((ARRAY['WITH_DEPOSIT'::character varying, 'PAY_ON_PICKUP'::character varying, 'PAY_IN_FULL'::character varying])::text[]))),
    CONSTRAINT reservations_pickup_fuel_percent_check CHECK (((pickup_fuel_percent >= 0) AND (pickup_fuel_percent <= 100))),
    CONSTRAINT reservations_pickup_mileage_check CHECK ((pickup_mileage >= (0)::numeric)),
    CONSTRAINT reservations_return_fuel_percent_check CHECK (((return_fuel_percent >= 0) AND (return_fuel_percent <= 100))),
    CONSTRAINT reservations_status_check CHECK (((status)::text = ANY ((ARRAY['CONFIRMED'::character varying, 'CANCELLED'::character varying, 'IN_PROGRESS'::character varying, 'COMPLETED'::character varying])::text[])))
);


--
-- Name: subscription_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subscription_payments (
    id uuid NOT NULL,
    company_id uuid NOT NULL,
    amount numeric(12,2) NOT NULL,
    paid_on date NOT NULL,
    covers_through date NOT NULL,
    method character varying(20) NOT NULL,
    note character varying(1000),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT subscription_payments_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT subscription_payments_method_check CHECK (((method)::text = ANY ((ARRAY['CASH'::character varying, 'TRANSFER'::character varying, 'CARD'::character varying, 'OTHER'::character varying])::text[])))
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email character varying(225) NOT NULL,
    password_hash character varying(255) NOT NULL,
    full_name character varying(150) NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: vehicles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vehicles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    brand character varying(80) NOT NULL,
    model character varying(100) NOT NULL,
    year integer NOT NULL,
    license_plate character varying(20) NOT NULL,
    vin character varying(17) NOT NULL,
    color character varying(50),
    mileage numeric(12,2) DEFAULT 0 NOT NULL,
    mileage_unit character varying(10) NOT NULL,
    transmission character varying(20) NOT NULL,
    fuel_type character varying(25) NOT NULL,
    daily_rate numeric(12,2) NOT NULL,
    currency character(3) DEFAULT 'DOP'::bpchar NOT NULL,
    operational_status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_vehicle_daily_rate CHECK ((daily_rate >= (0)::numeric)),
    CONSTRAINT chk_vehicle_fuel CHECK (((fuel_type)::text = ANY ((ARRAY['GASOLINE'::character varying, 'DIESEL'::character varying, 'HYBRID'::character varying, 'ELECTRIC'::character varying, 'PLUG_IN_HYBRID'::character varying])::text[]))),
    CONSTRAINT chk_vehicle_mileage CHECK ((mileage >= (0)::numeric)),
    CONSTRAINT chk_vehicle_mileage_unit CHECK (((mileage_unit)::text = ANY ((ARRAY['KM'::character varying, 'MILES'::character varying])::text[]))),
    CONSTRAINT chk_vehicle_status CHECK (((operational_status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'MAINTENANCE'::character varying, 'INACTIVE'::character varying])::text[]))),
    CONSTRAINT chk_vehicle_transmission CHECK (((transmission)::text = ANY ((ARRAY['AUTOMATIC'::character varying, 'MANUAL'::character varying])::text[]))),
    CONSTRAINT chk_vehicle_year CHECK (((year >= 1886) AND (year <= 2100)))
);


--
-- Name: companies companies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT companies_pkey PRIMARY KEY (id);


--
-- Name: company_change_events company_change_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_change_events
    ADD CONSTRAINT company_change_events_pkey PRIMARY KEY (id);


--
-- Name: company_change_requests company_change_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_change_requests
    ADD CONSTRAINT company_change_requests_pkey PRIMARY KEY (id);


--
-- Name: company_memberships company_memberships_company_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_memberships
    ADD CONSTRAINT company_memberships_company_id_user_id_key UNIQUE (company_id, user_id);


--
-- Name: company_memberships company_memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_memberships
    ADD CONSTRAINT company_memberships_pkey PRIMARY KEY (id);


--
-- Name: company_subscriptions company_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_subscriptions
    ADD CONSTRAINT company_subscriptions_pkey PRIMARY KEY (company_id);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: platform_plans platform_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_plans
    ADD CONSTRAINT platform_plans_pkey PRIMARY KEY (code);


--
-- Name: rental_payments rental_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rental_payments
    ADD CONSTRAINT rental_payments_pkey PRIMARY KEY (id);


--
-- Name: reservation_media reservation_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_media
    ADD CONSTRAINT reservation_media_pkey PRIMARY KEY (id);


--
-- Name: reservations reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_pkey PRIMARY KEY (id);


--
-- Name: subscription_payments subscription_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscription_payments
    ADD CONSTRAINT subscription_payments_pkey PRIMARY KEY (id);


--
-- Name: vehicles uq_vehicle_company_plate; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT uq_vehicle_company_plate UNIQUE (company_id, license_plate);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: vehicles vehicles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_pkey PRIMARY KEY (id);


--
-- Name: vehicles vehicles_vin_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_vin_key UNIQUE (vin);


--
-- Name: idx_change_events_request; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_change_events_request ON public.company_change_events USING btree (request_id, created_at);


--
-- Name: idx_change_requests_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_change_requests_company ON public.company_change_requests USING btree (company_id, created_at DESC);


--
-- Name: idx_customers_company_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_company_status ON public.customers USING btree (company_id, status);


--
-- Name: idx_rental_payments_reservation; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rental_payments_reservation ON public.rental_payments USING btree (company_id, reservation_id, created_at);


--
-- Name: idx_reservation_media_handover; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservation_media_handover ON public.reservation_media USING btree (company_id, reservation_id, handover_kind, created_at);


--
-- Name: idx_reservations_company_start; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservations_company_start ON public.reservations USING btree (company_id, starts_at);


--
-- Name: idx_reservations_one_open_rental; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_reservations_one_open_rental ON public.reservations USING btree (vehicle_id) WHERE ((status)::text = 'IN_PROGRESS'::text);


--
-- Name: idx_reservations_vehicle_period; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservations_vehicle_period ON public.reservations USING btree (vehicle_id, starts_at, ends_at) WHERE ((status)::text = 'CONFIRMED'::text);


--
-- Name: idx_reservations_visible_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservations_visible_company ON public.reservations USING btree (company_id, starts_at) WHERE (archived_at IS NULL);


--
-- Name: idx_subscription_payments_company_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscription_payments_company_date ON public.subscription_payments USING btree (company_id, paid_on);


--
-- Name: company_change_events company_change_events_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_change_events
    ADD CONSTRAINT company_change_events_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.company_change_requests(id);


--
-- Name: company_change_requests company_change_requests_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_change_requests
    ADD CONSTRAINT company_change_requests_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: company_memberships company_memberships_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_memberships
    ADD CONSTRAINT company_memberships_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: company_memberships company_memberships_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_memberships
    ADD CONSTRAINT company_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: company_subscriptions company_subscriptions_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_subscriptions
    ADD CONSTRAINT company_subscriptions_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: company_subscriptions company_subscriptions_plan_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_subscriptions
    ADD CONSTRAINT company_subscriptions_plan_code_fkey FOREIGN KEY (plan_code) REFERENCES public.platform_plans(code);


--
-- Name: customers customers_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: rental_payments rental_payments_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rental_payments
    ADD CONSTRAINT rental_payments_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: rental_payments rental_payments_reservation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rental_payments
    ADD CONSTRAINT rental_payments_reservation_id_fkey FOREIGN KEY (reservation_id) REFERENCES public.reservations(id);


--
-- Name: reservation_media reservation_media_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_media
    ADD CONSTRAINT reservation_media_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: reservation_media reservation_media_reservation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_media
    ADD CONSTRAINT reservation_media_reservation_id_fkey FOREIGN KEY (reservation_id) REFERENCES public.reservations(id) ON DELETE CASCADE;


--
-- Name: reservations reservations_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: reservations reservations_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);


--
-- Name: reservations reservations_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id);


--
-- Name: subscription_payments subscription_payments_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscription_payments
    ADD CONSTRAINT subscription_payments_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company_subscriptions(company_id);


--
-- Name: vehicles vehicles_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--

INSERT INTO public.platform_plans (code, name, monthly_amount, suggested_vehicles) VALUES
    ('INICIAL', 'Inicial', 2900, 15),
    ('CRECIMIENTO', 'Crecimiento', 5900, 50);
