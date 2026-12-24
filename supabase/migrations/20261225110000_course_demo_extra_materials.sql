-- Two more PDFs for the demo course, so there is something to ask Find about. Each is appended to
-- the published spec and to any draft, unless its url is already listed there. Files already
-- listed keep their place, so running this again changes nothing.
do $$
declare
  file jsonb;
begin
  for file in select * from jsonb_array_elements('[
    { "title": "Python loops guide", "url": "/extra-materials/python-loops-guide.pdf" },
    { "title": "Learning to program: common novice mistakes", "url": "/extra-materials/common-novice-mistakes.pdf" }
  ]'::jsonb)
  loop
    update public.courses
    set spec = jsonb_set(spec, '{extraMaterials}', coalesce(spec->'extraMaterials', '[]'::jsonb) || jsonb_build_array(file))
    where id = 'intro_python'
      and not coalesce(spec->'extraMaterials', '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('url', file->'url'));

    update public.courses
    set draft = jsonb_set(draft, '{extraMaterials}', coalesce(draft->'extraMaterials', '[]'::jsonb) || jsonb_build_array(file))
    where id = 'intro_python'
      and draft is not null
      and not coalesce(draft->'extraMaterials', '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('url', file->'url'));
  end loop;
end $$;
