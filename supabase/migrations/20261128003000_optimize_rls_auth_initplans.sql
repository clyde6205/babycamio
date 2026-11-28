-- Evaluate auth.uid()/auth.jwt() once per statement rather than once per row.
-- Preserve each policy's table, name, command, role list, permissive mode,
-- USING expression and WITH CHECK expression.
DO $$
DECLARE
  policy_record record;
  role_list text;
  using_expression text;
  check_expression text;
  create_statement text;
BEGIN
  FOR policy_record IN
    SELECT *
    FROM pg_policies
    WHERE schemaname IN ('public', 'storage')
      AND (
        coalesce(qual, '') LIKE '%auth.uid()%'
        OR coalesce(qual, '') LIKE '%auth.jwt()%'
        OR coalesce(with_check, '') LIKE '%auth.uid()%'
        OR coalesce(with_check, '') LIKE '%auth.jwt()%'
      )
  LOOP
    SELECT string_agg(
      CASE WHEN role_name::text = 'public' THEN 'PUBLIC'
           ELSE quote_ident(role_name::text)
      END,
      ', ' ORDER BY role_name
    )
    INTO role_list
    FROM unnest(policy_record.roles) AS role_name;

    using_expression := replace(
      replace(policy_record.qual, 'auth.uid()', '(select auth.uid())'),
      'auth.jwt()', '(select auth.jwt())'
    );
    check_expression := replace(
      replace(policy_record.with_check, 'auth.uid()', '(select auth.uid())'),
      'auth.jwt()', '(select auth.jwt())'
    );

    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename
    );

    create_statement := format(
      'CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename,
      policy_record.permissive,
      policy_record.cmd,
      role_list
    );

    IF using_expression IS NOT NULL THEN
      create_statement := create_statement || format(' USING (%s)', using_expression);
    END IF;
    IF check_expression IS NOT NULL THEN
      create_statement := create_statement || format(' WITH CHECK (%s)', check_expression);
    END IF;

    EXECUTE create_statement;
  END LOOP;
END
$$;
