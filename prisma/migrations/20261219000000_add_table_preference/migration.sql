-- テーブル画面の表示列の設定を「ユーザー × DB × テーブル」で持つ（#271）。
-- DB名・テーブル名は大文字小文字を区別するため utf8mb4_bin にする。
CREATE TABLE `TablePreference` (
    `userId` VARCHAR(191) NOT NULL,
    `databaseName` VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    `tableName` VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    `columnsJson` MEDIUMTEXT NOT NULL,
    `summaryColumn` VARCHAR(64) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`userId`, `databaseName`, `tableName`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `TablePreference` ADD CONSTRAINT `TablePreference_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
