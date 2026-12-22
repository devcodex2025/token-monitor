ALTER TABLE token_monitor.demo_portfolio_imports
  DROP CONSTRAINT demo_portfolio_imports_imported_count_check,
  ADD CONSTRAINT demo_portfolio_imports_imported_count_check
    CHECK (imported_count BETWEEN 1 AND 50);
