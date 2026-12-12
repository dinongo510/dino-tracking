-- DINO COACH — 0032: cập nhật progression_rule dạng scheme cho 2 bài chính (block A, B) của mẫu NASM 6 tuần.
-- ĐỂ DINO / CLAUDE CHẠY TAY TRÊN PRODUCTION SAU KHI DUYỆT (idempotent).
update public.program_templates
set payload = jsonb_set(
  payload,
  '{sessions}',
  (
    select jsonb_agg(
      jsonb_set(
        sess,
        '{blocks}',
        (
          select jsonb_agg(
            case
              when (blk->>'label') in ('A', 'B') then
                jsonb_set(
                  blk,
                  '{items}',
                  (
                    select jsonb_agg(
                      jsonb_set(
                        it,
                        '{progression_rule}',
                        '{"type":"scheme","weeks":[[3,12],[3,12],[4,10],[4,10],[4,8],[4,8]],"upper_kg":1,"lower_kg":2}'::jsonb
                      )
                    )
                    from jsonb_array_elements(blk->'items') as it
                  )
                )
              else blk
            end
          )
          from jsonb_array_elements(sess->'blocks') as blk
        )
      )
    )
    from jsonb_array_elements(payload->'sessions') as sess
  )
)
where name = 'Giảm mỡ – NASM P2/P3 Full body 3 buổi (sửa tư thế)';
