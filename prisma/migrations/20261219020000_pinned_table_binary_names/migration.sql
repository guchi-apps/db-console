-- PinnedTable のDB名・テーブル名を TablePreference と同じく大文字小文字を区別する照合順序にする（#285）。
-- 主キーが区別しないと、大文字小文字だけが違うテーブルを別々にピン留めできない。
ALTER TABLE `PinnedTable`
    MODIFY `databaseName` VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    MODIFY `tableName` VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
