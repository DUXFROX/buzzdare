-- =============================================================================
-- Buzzdare — 7 languages (15/12/2026): English, French, German, Spanish, Italian,
-- Dutch, Portuguese (Brazil).
--
--   * Dares: one column per language. A missing translation falls back to English.
--   * Notifications: their texts per language (private.push_text), with the same
--     fallback. The player's language is profile_private.locale (any 2-letter code).
--   * Written dares: the filter knows the words of the 5 new languages too.
-- =============================================================================

alter table public.challenges
  add column text_de text check (text_de is null or char_length(text_de) between 5 and 200),
  add column text_es text check (text_es is null or char_length(text_es) between 5 and 200),
  add column text_it text check (text_it is null or char_length(text_it) between 5 and 200),
  add column text_nl text check (text_nl is null or char_length(text_nl) between 5 and 200),
  add column text_pt text check (text_pt is null or char_length(text_pt) between 5 and 200);

-- The dare in the player's language (English if not translated), {target} replaced.
create or replace function private.challenge_text(p_challenge_id bigint, p_target uuid, p_locale text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select replace(
    coalesce(
      case p_locale
        when 'fr' then c.text_fr
        when 'de' then c.text_de
        when 'es' then c.text_es
        when 'it' then c.text_it
        when 'nl' then c.text_nl
        when 'pt' then c.text_pt
      end,
      c.text_en
    ),
    '{target}',
    coalesce((select p.pseudo from public.profiles p where p.id = p_target), '?')
  )
  from public.challenges c where c.id = p_challenge_id
$$;

-- Notification texts. Generic on purpose: the dare itself is only shown in the app.
create function private.push_text(p_key text, p_locale text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    (select t.text from (values
      ('dare_title', 'en', 'You''ve been Buzzed! ⚡'),
      ('dare_title', 'fr', 'Ça buzze pour toi ! ⚡'),
      ('dare_title', 'de', 'Du wurdest gebuzzt! ⚡'),
      ('dare_title', 'es', '¡Te han buzzeado! ⚡'),
      ('dare_title', 'it', 'Ti hanno buzzato! ⚡'),
      ('dare_title', 'nl', 'Je bent gebuzzd! ⚡'),
      ('dare_title', 'pt', 'Chegou um buzz pra você! ⚡'),
      ('dare_body', 'en', 'Open Buzzdare to see your dare.'),
      ('dare_body', 'fr', 'Ouvre Buzzdare pour découvrir ton défi.'),
      ('dare_body', 'de', 'Öffne Buzzdare und sieh dir deine Mutprobe an.'),
      ('dare_body', 'es', 'Abre Buzzdare para ver tu reto.'),
      ('dare_body', 'it', 'Apri Buzzdare per scoprire la tua sfida.'),
      ('dare_body', 'nl', 'Open Buzzdare om je uitdaging te zien.'),
      ('dare_body', 'pt', 'Abra o Buzzdare para ver seu desafio.'),
      ('duel_title', 'en', 'Duel: your opponent gave their result'),
      ('duel_title', 'fr', 'Duel : ton adversaire a donné son résultat'),
      ('duel_title', 'de', 'Duell: Dein Gegner hat sein Ergebnis angegeben'),
      ('duel_title', 'es', 'Duelo: tu rival ya dio su resultado'),
      ('duel_title', 'it', 'Duello: il tuo avversario ha dato il suo risultato'),
      ('duel_title', 'nl', 'Duel: je tegenstander heeft de uitslag doorgegeven'),
      ('duel_title', 'pt', 'Duelo: seu adversário já deu o resultado'),
      ('duel_body', 'en', 'Open Buzzdare to give yours.'),
      ('duel_body', 'fr', 'Ouvre Buzzdare pour donner le tien.'),
      ('duel_body', 'de', 'Öffne Buzzdare und gib deins an.'),
      ('duel_body', 'es', 'Abre Buzzdare para dar el tuyo.'),
      ('duel_body', 'it', 'Apri Buzzdare per dare il tuo.'),
      ('duel_body', 'nl', 'Open Buzzdare om die van jou door te geven.'),
      ('duel_body', 'pt', 'Abra o Buzzdare para dar o seu.'),
      ('secret_title', 'en', 'You were the target of a secret mission! 🕵️'),
      ('secret_title', 'fr', 'Tu étais la cible d''une mission secrète ! 🕵️'),
      ('secret_title', 'de', 'Du warst das Ziel einer geheimen Mission! 🕵️'),
      ('secret_title', 'es', '¡Eras el objetivo de una misión secreta! 🕵️'),
      ('secret_title', 'it', 'Eri il bersaglio di una missione segreta! 🕵️'),
      ('secret_title', 'nl', 'Je was het doelwit van een geheime missie! 🕵️'),
      ('secret_title', 'pt', 'Você era o alvo de uma missão secreta! 🕵️'),
      ('confirm_title', 'en', 'A dare needs your confirmation'),
      ('confirm_title', 'fr', 'Un défi attend ta confirmation'),
      ('confirm_title', 'de', 'Eine Mutprobe wartet auf deine Bestätigung'),
      ('confirm_title', 'es', 'Un reto espera tu confirmación'),
      ('confirm_title', 'it', 'Una sfida aspetta la tua conferma'),
      ('confirm_title', 'nl', 'Een uitdaging wacht op je bevestiging'),
      ('confirm_title', 'pt', 'Um desafio está esperando sua confirmação'),
      ('confirm_body', 'en', 'Open Buzzdare to confirm it.'),
      ('confirm_body', 'fr', 'Ouvre Buzzdare pour confirmer.'),
      ('confirm_body', 'de', 'Öffne Buzzdare, um sie zu bestätigen.'),
      ('confirm_body', 'es', 'Abre Buzzdare para confirmarlo.'),
      ('confirm_body', 'it', 'Apri Buzzdare per confermarla.'),
      ('confirm_body', 'nl', 'Open Buzzdare om te bevestigen.'),
      ('confirm_body', 'pt', 'Abra o Buzzdare para confirmar.')
    ) as t(key, locale, text)
    where t.key = p_key and t.locale = p_locale),
    (select t.text from (values
      ('dare_title', 'You''ve been Buzzed! ⚡'),
      ('dare_body', 'Open Buzzdare to see your dare.'),
      ('duel_title', 'Duel: your opponent gave their result'),
      ('duel_body', 'Open Buzzdare to give yours.'),
      ('secret_title', 'You were the target of a secret mission! 🕵️'),
      ('confirm_title', 'A dare needs your confirmation'),
      ('confirm_body', 'Open Buzzdare to confirm it.')
    ) as t(key, text)
    where t.key = p_key)
  )
$$;

-- Pushes: same as before, texts from private.push_text.
create or replace function private.send_pushes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_messages jsonb;
  v_count    integer;
  v_request  bigint;
begin
  with pending as (
    select c.id
    from public.game_challenges c
    where not c.push_sent and c.status = 'sent'
    order by c.sent_at
    limit 100
    for update skip locked
  ), marked as (
    update public.game_challenges c set push_sent = true
    from pending p where c.id = p.id
    returning c.game_id, c.player_id as user_id, 'dare'::text as kind, false as duel
  ), confirm_pending as (
    select c.id
    from public.game_challenges c
    where c.status = 'awaiting_validation' and not c.confirm_push_sent
      and coalesce(c.target_id, c.sent_by) is not null
    order by c.answered_at
    limit 100
    for update skip locked
  ), confirm_marked as (
    update public.game_challenges c set confirm_push_sent = true
    from confirm_pending p where c.id = p.id
    returning c.game_id, coalesce(c.target_id, c.sent_by) as user_id, 'confirm'::text as kind,
              c.duel_id is not null as duel
  ), messages as (
    select * from marked
    union all
    select * from confirm_marked
  )
  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', case
             when m.kind = 'dare' then
               private.push_text('dare_title', pp.locale)
             when m.duel then
               private.push_text('duel_title', pp.locale)
             when g.mode = 'sneaky' then
               private.push_text('secret_title', pp.locale)
             else
               private.push_text('confirm_title', pp.locale)
           end,
           'body', case
             when m.kind = 'dare' then
               private.push_text('dare_body', pp.locale)
             when m.duel then
               private.push_text('duel_body', pp.locale)
             else
               private.push_text('confirm_body', pp.locale)
           end,
           'sound', 'default',
           'priority', 'high',
           'channelId', 'dares',
           'data', jsonb_build_object('type', m.kind, 'game_id', m.game_id)
         )), count(*)
  into v_messages, v_count
  from messages m
  join public.games g on g.id = m.game_id
  join private.push_tokens t on t.user_id = m.user_id
  join public.profile_private pp on pp.user_id = m.user_id;

  if v_messages is not null and exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'net' and p.proname = 'http_post'
  ) then
    begin
      v_request := net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := v_messages,
        headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json')
      );
      -- Remember which token each ticket of the answer is about (same order).
      insert into private.push_batches (request_id, tokens)
      select v_request, array_agg(m ->> 'to' order by n)
      from jsonb_array_elements(v_messages) with ordinality as x(m, n);
    exception when others then
      raise warning 'Push sending failed: %', sqlerrm;
    end;
  end if;
  return coalesce(v_count, 0);
end;
$$;

-- Written dares: the same rules, with the words of the 5 new languages.
create or replace function private.dare_text_problem(p_text text, p_mode public.game_mode)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_plain text;
begin
  if p_text is null or char_length(p_text) < 5 then
    return 'DARE_TEXT_TOO_SHORT';
  end if;
  if char_length(p_text) > 200 then
    return 'DARE_TEXT_TOO_LONG';
  end if;
  -- No links, e-mail addresses or phone numbers (spam, personal data).
  if p_text ~* '(https?://|www\.|@|\m[a-z0-9-]+\.(com|net|org|fr|be|eu|io|me|ly|gg|co|app)\M)'
     or p_text ~ '[0-9]([ .-]?[0-9]){7,}' then
    return 'DARE_TEXT_NOT_ALLOWED';
  end if;
  v_plain := ' ' || regexp_replace(
    translate(replace(lower(p_text), 'ß', 'ss'),
              'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸŒÆ',
              'aaaaaaceeeeiiiinooooouuuuyyoaaaaaaaceeeeiiiinooooouuuuyyoa'),
    '[^a-z0-9]+', ' ', 'g') || ' ';
  if v_plain ~ ('\m(' || array_to_string(array[
       -- alcohol
       'alcoo?l\w*', 'alcohol\w*', 'bieres?', 'beers?', 'vins?', 'wines?', 'vodka', 'whiske?y', 'rhum', 'rum',
       'tequila', 'cocktails?', 'liqueurs?', 'liquor', 'shots?', 'shooters?', 'aperos?', 'ivres?', 'drunk',
       'bourre(e|s|es)?', 'booze', 'bar',
       -- sexual content, nudity
       'sex\w*', 'porn\w*', 'nue?s?', 'nudes?', 'naked', 'nudite', 'nudity', 'deshabill\w*', 'undress\w*',
       'strip\w*', 'lingerie', 'underwear', 'sous vetements?', 'culottes?', 'calecons?', 'soutien gorge',
       'seins?', 'breasts?', 'boobs?', 'fesses?', 'butt', 'erotic\w*', 'erotique\w*', 'orgasm\w*', 'masturb\w*',
       'lap dance',
       -- danger, illegal acts, public places, strangers
       'couteaux?', 'knife', 'knives', 'feu', 'fire', 'briquets?', 'lighters?', 'bougies?', 'candles?',
       'conduire', 'drive', 'driving', 'voiture', 'routes?', 'roads?', 'rues?', 'streets?', 'traffic',
       'circulation', 'toits?', 'roofs?', 'balcons?', 'balcony', 'escalad\w*', 'grimp\w*', 'climb\w*',
       'drogues?', 'drugs?', 'weed', 'cannabis', 'voler', 'steal\w*', 'shoplift\w*', 'police',
       'inconnu(e|s|es)?', 'strangers?', 'etrangl\w*', 'choke', 'respiration', 'breath\w*', 'vertige', 'dizzy',
       'dehors', 'outside', 'voisin(e|s|es)?', 'neighbou?rs?', 'suicid\w*', 'armes?', 'guns?', 'poison\w*',
       -- insults
       'connard\w*', 'connasse\w*', 'salope\w*', 'pute\w*', 'putain\w*', 'encul\w*', 'batard\w*', 'niqu\w*',
       'ntm', 'fdp', 'pd', 'pedes?', 'tapettes?', 'gouines?', 'negres?', 'bougnoul\w*', 'fuck\w*', 'shit\w*',
       'bitch\w*', 'cunt\w*', 'whores?', 'sluts?', 'fags?', 'faggots?', 'nigg\w*', 'dicks?', 'cocks?', 'pussy',
       'assholes?',
       -- German
       'alkohol\w*', 'bier\w*', 'wein', 'weine', 'schnaps\w*', 'wodka', 'betrunken\w*', 'besoffen\w*', 'saufen',
       'nackt\w*', 'porno\w*', 'ausziehen', 'entkleid\w*', 'unterwasche', 'titten', 'arsch\w*', 'hintern',
       'messer', 'feuer\w*', 'kerzen?', 'autos?', 'autofahren', 'strassen?', 'dach', 'dacher', 'klettern',
       'drogen', 'kiffen', 'klauen', 'stehlen', 'polizei', 'fremde\w*', 'ersticken', 'atem', 'draussen',
       'nachbar\w*', 'waffen?', 'vergift\w*', 'fotze\w*', 'huren?', 'schlampe\w*', 'wichser\w*', 'schwuchtel\w*',
       -- Spanish
       'cervezas?', 'vinos?', 'chupitos?', 'borrach\w*', 'emborrach\w*', 'desnud\w*', 'sexo', 'tetas?',
       'culos?', 'ropa interior', 'sujetador\w*', 'cuchillos?', 'fuego', 'mechero\w*', 'conducir', 'coches?',
       'carreteras?', 'calles?', 'tejados?', 'azoteas?', 'trepar', 'porros?', 'robar', 'policia',
       'desconocid\w*', 'ahog\w*', 'vecin\w*', 'pistolas?', 'veneno\w*', 'putas?', 'putos?', 'cabron\w*',
       'gilipollas', 'maricon\w*', 'joder',
       -- Italian
       'alcol\w*', 'birr[ae]', 'vino', 'vini', 'ubriac\w*', 'sbronz\w*', 'nud[oaie]', 'sesso', 'spogli\w*',
       'mutande', 'reggiseno', 'tette', 'coltell[oi]', 'fuoco', 'accendin[oi]', 'candel[ae]', 'guidare',
       'strad[ae]', 'tett[oi]', 'arrampic\w*', 'droghe', 'rubare', 'polizia', 'sconosciut\w*', 'soffoc\w*',
       'armi', 'veleno', 'cazz\w*', 'stronz\w*', 'puttan\w*', 'troi[ae]', 'froci\w*',
       -- Dutch
       'wijn\w*', 'shotjes?', 'dronken', 'zuipen', 'naakt\w*', 'seks\w*', 'uitkleden', 'ondergoed', 'borsten',
       'tieten', 'kont', 'vuur\w*', 'aansteker\w*', 'kaars\w*', 'straat', 'straten', 'daken', 'klimmen',
       'wiet', 'stelen', 'politie', 'vreemde\w*', 'stikken', 'adem\w*', 'buiten', 'buren', 'wapens?',
       'vergif\w*', 'kut\w*', 'klootzak\w*', 'hoer\w*', 'slet\w*', 'flikker\w*', 'kanker\w*',
       -- Portuguese
       'cervejas?', 'vinhos?', 'cachaca', 'bebad\w*', 'porre', 'nuas?', 'pelad[oa]s?', 'cueca\w*',
       'calcinha\w*', 'sutia', 'peitos?', 'bunda\w*', 'facas?', 'fogo', 'isqueiro\w*', 'dirigir', 'carros?',
       'estradas?', 'ruas?', 'telhados?', 'maconha', 'roubar', 'desconhecid\w*', 'sufoc\w*', 'vizinh\w*',
       'porra', 'caralho', 'viad[oa]s?', 'buceta'
     ], '|') || ')\M') then
    return 'DARE_TEXT_NOT_ALLOWED';
  end if;
  -- Kisses and hugs: Couple mode only, as in the catalog.
  if p_mode <> 'couple' and v_plain ~ ('\m(' || array_to_string(array[
       'bisous?', 'embrass\w*', 'calins?', 'kiss\w*', 'cuddl\w*', 'hugs?', 'hugging', 'hugged',
       'kuss\w*', 'kusse', 'umarm\w*', 'kuschel\w*',              -- German
       'besos?', 'besar\w*', 'abraz\w*',                          -- Spanish
       'baci', 'bacio', 'baciar\w*', 'abbracc\w*', 'coccol\w*',  -- Italian
       'kus', 'zoen\w*', 'knuffel\w*',                            -- Dutch
       'beij\w*', 'abraco\w*', 'abracar\w*'                      -- Portuguese
     ], '|') || ')\M') then
    return 'DARE_TEXT_NOT_ALLOWED';
  end if;
  return null;
end;
$$;

revoke all on function private.push_text(text, text) from public, anon, authenticated;
