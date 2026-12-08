-- re: is free and open source: no trial, no purchases. Drops what 002_pro.sql created.
alter table devices drop column if exists install_hash;
drop table if exists purchase_teams, purchase_installs, purchases, install_teams, team_trials, installs;
