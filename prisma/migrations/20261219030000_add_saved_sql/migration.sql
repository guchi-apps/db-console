-- SQL実行画面で名前を付けて保存したSQL（#273）。
-- DB名と保存名は大文字小文字・濁点を区別する照合順序にする。区別しないと、別のつもりで付けた
-- 名前が同じ扱いになり、上書き保存で元のSQLが失われる。
CREATE TABLE `SavedSql` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `databaseName` VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    `name` VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    `sqlText` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SavedSql_userId_databaseName_name_key`(`userId`, `databaseName`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `SavedSql` ADD CONSTRAINT `SavedSql_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
