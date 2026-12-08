-- The relay stops holding Resend team ids: team_ref becomes SHA-256(team_id) in hex, the form new app
-- builds send. Older builds still send the raw id; the subscriptions route hashes it on the way in.
update subscriptions
set team_ref = encode(sha256(convert_to(team_ref, 'UTF8')), 'hex')
where team_ref !~ '^[0-9a-f]{64}$';
