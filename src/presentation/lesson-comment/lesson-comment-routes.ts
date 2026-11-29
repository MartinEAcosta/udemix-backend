import { Router } from "express";

import { DependencyContainer } from "../dependency-container";

export class LessonCommentRouter {

    static get routes() : Router {

        const router = Router();

        const { lessonCommentController , authMiddleware } = DependencyContainer.getInstance();

        // Antes que las rutas con :id para que 'teacher' nunca se tome como id.
        router.get(
            '/teacher/pending',
            [ authMiddleware.validateJWT ],
            lessonCommentController.findPendingQuestions
        );

        router.get(
            '/lesson/:id_lesson',
            [ authMiddleware.validateJWT ],
            lessonCommentController.findLessonQuestions
        );

        router.post(
            '/lesson/:id_lesson',
            [ authMiddleware.validateJWT ],
            lessonCommentController.createQuestion
        );

        router.get(
            '/:id/replies',
            [ authMiddleware.validateJWT ],
            lessonCommentController.findCommentReplies
        );

        router.post(
            '/:id/replies',
            [ authMiddleware.validateJWT ],
            lessonCommentController.replyToComment
        );

        router.put(
            '/:id',
            [ authMiddleware.validateJWT ],
            lessonCommentController.updateComment
        );

        router.delete(
            '/:id',
            [ authMiddleware.validateJWT ],
            lessonCommentController.deleteComment
        );

        return router;
    }
}
